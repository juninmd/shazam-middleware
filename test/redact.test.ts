import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import express from 'express';
import request from 'supertest';
import exceptionMiddleware from '../bin/middleware/exceptionMiddleware';
import logMiddleware from '../bin/middleware/logMiddleware';
import { redactPath } from '../bin/util/requestUrl';

describe('redactPath', () => {
    it.each([
        ['/x', '/x'],
        ['/x?', '/x?'],
        ['/x?page=2&sort=name', '/x?page=2&sort=name'],
        ['/x?token=abc&page=2', '/x?token=[REDACTED]&page=2'],
        ['/x?token=a&token=b', '/x?token=[REDACTED]&token=[REDACTED]'],
        ['/x?access_token=a&accessToken=b&ACCESS-TOKEN=c', '/x?access_token=[REDACTED]&accessToken=[REDACTED]&ACCESS-TOKEN=[REDACTED]'],
        ['/x?user%5Bpassword%5D=abc&user[pass]=d', '/x?user%5Bpassword%5D=[REDACTED]&user[pass]=[REDACTED]'],
        ['/x?token=a=b=c', '/x?token=[REDACTED]'],
        ['/x?token&token=', '/x?token&token='],
        ['/x?%E0%A4%A=1&code=abc', '/x?%E0%A4%A=1&code=[REDACTED]'],
        ['/x?tokenizer=bpe&keyboard=abnt', '/x?tokenizer=bpe&keyboard=abnt'],
    ])('%s -> %s', (input, expected) => {
        expect(redactPath(input)).toBe(expected);
    });

    it('takes extra keys, hides the whole query, or stays out of the way', () => {
        expect(redactPath('/x?order_id=9&page=2', { redact: { queryKeys: ['orderId'] } })).toBe('/x?order_id=[REDACTED]&page=2');
        expect(redactPath('/x?anything=9', { redact: { queryAll: true } })).toBe('/x?[REDACTED]');
        expect(redactPath('/x?token=abc', { redact: false })).toBe('/x?token=abc');
    });
});

describe('a secret in the query string', () => {
    const originalFetch = globalThis.fetch;
    const spies: { mockRestore(): void }[] = [];
    afterEach(() => {
        globalThis.fetch = originalFetch;
        spies.splice(0).forEach((spy) => spy.mockRestore());
    });

    it('reaches neither the request log nor any alert channel', async () => {
        const sent: string[] = [];
        globalThis.fetch = (async (_url: any, init: any) => {
            sent.push(String(init.body));
            return new Response('ok');
        }) as any;
        const printed: string[] = [];
        spies.push(spyOn(console, 'log').mockImplementation((line) => void printed.push(String(line))));
        spies.push(spyOn(console, 'error').mockImplementation((line) => void printed.push(String(line))));

        const options = {
            api: { name: 'a', version: 1 },
            slack: { urlHook: 'https://hooks.example.test/x', channel: 'c' },
            telegram: { botToken: 'fake', chatId: '1' },
            discord: { webhookUrl: 'https://discord.example.test/x' },
        };
        const app = express();
        app.use(logMiddleware(options).log);
        app.get('/login', () => { throw new Error('boom'); });
        app.use(exceptionMiddleware(options).exception);
        await request(app).get('/login?token=fake-123&page=2');
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(sent).toHaveLength(3);
        expect(sent.concat(printed).join('\n')).not.toContain('fake-123');
        expect(printed.some((line) => line.includes('/login?token=[REDACTED]&page=2'))).toBe(true);
    });
});
