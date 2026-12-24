import { describe, it, expect, spyOn } from 'bun:test';
import { requestApi } from '../bin/api/baseApi';
import slackApi from '../bin/api/slackApi';
import telegramApi from '../bin/api/telegramApi';
import discordApi from '../bin/api/discordApi';
import { isRetryableStatus, parseRetryAfter, resolveRetryPolicy, retryDelayMs } from '../bin/util/retryPolicy';

const mockFetch = async (responses: Array<() => Response | Promise<Response>>, run: () => Promise<any>) => {
    let calls = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
        const next = responses[Math.min(calls, responses.length - 1)];
        calls++;
        return next();
    }) as any;
    try {
        const result = await run();
        return { calls, result };
    } catch (error) {
        return { calls, error };
    } finally {
        globalThis.fetch = original;
    }
};

const jsonOk = () => new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
});

const fastRetry = { attempts: 3, baseDelayMs: 1, maxDelayMs: 5 };

describe('retry policy helpers', () => {
    it('normalizes options and disables retries on false', () => {
        expect(resolveRetryPolicy(undefined)).toEqual({ attempts: 3, baseDelayMs: 200, maxDelayMs: 5000 });
        expect(resolveRetryPolicy(false)).toEqual({ attempts: 1, baseDelayMs: 0, maxDelayMs: 0 });
        expect(resolveRetryPolicy({ attempts: 99, baseDelayMs: -1, maxDelayMs: 999999 }))
            .toEqual({ attempts: 10, baseDelayMs: 0, maxDelayMs: 60000 });
        expect(resolveRetryPolicy({ attempts: 2.9, baseDelayMs: Number.NaN, maxDelayMs: 7 }))
            .toEqual({ attempts: 2, baseDelayMs: 200, maxDelayMs: 7 });
    });

    it('classifies only 429 and 5xx as retryable', () => {
        expect(isRetryableStatus(429)).toBe(true);
        expect(isRetryableStatus(500)).toBe(true);
        expect(isRetryableStatus(599)).toBe(true);
        expect(isRetryableStatus(400)).toBe(false);
        expect(isRetryableStatus(404)).toBe(false);
        expect(isRetryableStatus(600)).toBe(false);
    });

    it('parses Retry-After seconds, HTTP dates, and ignores garbage', () => {
        expect(parseRetryAfter('2')).toBe(2000);
        expect(parseRetryAfter(' 0 ')).toBe(0);
        expect(parseRetryAfter('Sun, 24 Dec 2026 12:00:05 GMT', Date.parse('Sun, 24 Dec 2026 12:00:00 GMT'))).toBe(5000);
        expect(parseRetryAfter('Sun, 24 Dec 2026 11:59:00 GMT', Date.parse('Sun, 24 Dec 2026 12:00:00 GMT'))).toBe(0);
        expect(parseRetryAfter('not-a-date')).toBeUndefined();
        expect(parseRetryAfter(null)).toBeUndefined();
        expect(parseRetryAfter('')).toBeUndefined();
    });

    it('computes exponential backoff capped at maxDelayMs and honors Retry-After', () => {
        const policy = resolveRetryPolicy({ baseDelayMs: 100, maxDelayMs: 250 });
        expect(retryDelayMs(policy, 1)).toBe(100);
        expect(retryDelayMs(policy, 2)).toBe(200);
        expect(retryDelayMs(policy, 3)).toBe(250);
        expect(retryDelayMs(policy, 1, 1000)).toBe(250);
        expect(retryDelayMs(policy, 1, 50)).toBe(50);
    });
});

describe('requestApi retry behavior', () => {
    it('retries a transient 503 and returns the later success', async () => {
        const { calls, result } = await mockFetch(
            [() => new Response('unavailable', { status: 503 }), jsonOk],
            () => requestApi({ url: 'https://hooks.example.test/x', retry: fastRetry })
        );
        expect(calls).toBe(2);
        expect(result).toEqual({ ok: true });
    });

    it('retries a network error and returns the later success', async () => {
        const { calls, result } = await mockFetch(
            [() => { throw new TypeError('fetch failed'); }, jsonOk],
            () => requestApi({ url: 'https://hooks.example.test/x', retry: fastRetry })
        );
        expect(calls).toBe(2);
        expect(result).toEqual({ ok: true });
    });

    it('honors Retry-After on 429 before retrying', async () => {
        const { calls, result } = await mockFetch(
            [() => new Response('slow down', { status: 429, headers: { 'Retry-After': '1' } }), jsonOk],
            () => requestApi({ url: 'https://hooks.example.test/x', retry: { attempts: 2, baseDelayMs: 1, maxDelayMs: 5 } })
        );
        expect(calls).toBe(2);
        expect(result).toEqual({ ok: true });
    });

    it('stops after the configured attempts and surfaces the last 503', async () => {
        const { calls, error } = await mockFetch(
            [() => new Response('unavailable', { status: 503 })],
            () => requestApi({ url: 'https://hooks.example.test/x', retry: fastRetry })
        );
        expect(calls).toBe(3);
        expect((error as any).statusCode).toBe(503);
        expect((error as any).message.developerMessage).toContain('HTTP Error 503');
    });

    it('does not retry a client error such as 400', async () => {
        const { calls, error } = await mockFetch(
            [() => new Response('bad request', { status: 400 })],
            () => requestApi({ url: 'https://hooks.example.test/x', retry: fastRetry })
        );
        expect(calls).toBe(1);
        expect((error as any).statusCode).toBe(400);
    });

    it('fails without calling fetch when the webhook URL is missing', async () => {
        const { calls, error } = await mockFetch(
            [jsonOk],
            () => requestApi({ url: '', retry: fastRetry })
        );
        expect(calls).toBe(0);
        expect((error as any).statusCode).toBe(500);
        expect((error as any).message.developerMessage).toBe('Missing webhook URL');
    });

    it('disables retries with retry: false', async () => {
        const { calls, error } = await mockFetch(
            [() => new Response('unavailable', { status: 503 }), jsonOk],
            () => requestApi({ url: 'https://hooks.example.test/x', retry: false })
        );
        expect(calls).toBe(1);
        expect((error as any).statusCode).toBe(503);
    });
});

describe('notifier APIs forward retry options', () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    it('slack, telegram, and discord honor retry: false from shazam options', async () => {
        const log = spyOn(console, 'log').mockImplementation(() => {});
        const err = spyOn(console, 'error').mockImplementation(() => {});
        try {
            for (const send of [
                () => slackApi({ api: { name: 'a', version: '1' }, slack: { urlHook: 'https://hooks.example.test/x' }, retry: false }, [{}]),
                () => telegramApi({ telegram: { botToken: 'fake-123', chatId: '1' }, retry: false }, 'hi'),
                () => discordApi({ discord: { webhookUrl: 'https://discord.example.test/x' }, retry: false }, { content: 'hi' }),
            ]) {
                let calls = 0;
                const original = globalThis.fetch;
                globalThis.fetch = (async () => {
                    calls++;
                    return new Response('unavailable', { status: 503 });
                }) as any;
                try {
                    send();
                    await wait(20);
                } finally {
                    globalThis.fetch = original;
                }
                expect(calls).toBe(1);
            }
        } finally {
            log.mockRestore();
            err.mockRestore();
        }
    });
});
