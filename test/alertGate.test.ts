import { describe, it, expect, afterEach, spyOn } from 'bun:test';
import express from 'express';
import request from 'supertest';
import shazamFactory from '../app';
import { createAlertGate, MAX_REMEMBERED } from '../bin/util/alertGate';

const clock = () => {
    let time = 1_000_000;
    return { now: () => time, advance: (ms: number) => { time += ms; } };
};
const failure = (message: string, line = 1) => ({ message, statusCode: 500, stack: `Error: ${message}\n    at db (/app/db.ts:${line}:1)` });

describe('createAlertGate', () => {
    it('sends the first of 100 equal errors, and the count with the next one after the window', () => {
        const { now, advance } = clock();
        const gate = createAlertGate({ dedupeWindowMs: 60_000 }, now);
        const admitted = Array.from({ length: 100 }, () => gate.admit('Route', failure('down'))).filter(Boolean);
        expect(admitted).toEqual(['Route']);

        advance(60_000);
        expect(gate.admit('Route', failure('down'))).toBe('Route (+99 since the last alert)');
        advance(60_000);
        expect(gate.admit('Route', failure('down'))).toBe('Route');
    });

    it('does not join errors with another message, line, status or type', () => {
        const gate = createAlertGate(undefined, clock().now);
        expect(gate.admit('Route', failure('down'))).toBe('Route');
        expect(gate.admit('Route', failure('timeout'))).toBe('Route');
        expect(gate.admit('Route', failure('down', 2))).toBe('Route');
        expect(gate.admit('Route', { ...failure('down'), statusCode: 503 })).toBe('Route');
        expect(gate.admit('Global Error', failure('down'))).toBe('Global Error');
    });

    it('stops at the limit per minute, says it once, and still counts what was left out', () => {
        const log = spyOn(console, 'log').mockImplementation(() => {});
        const { now, advance } = clock();
        const gate = createAlertGate({ maxPerMinute: 2 }, now);
        expect([1, 2, 3, 4].map((n) => gate.admit('Route', failure(`error ${n}`)))).toEqual(['Route', 'Route', null, null]);
        expect(log).toHaveBeenCalledTimes(1);
        log.mockRestore();

        advance(60_000);
        expect(gate.admit('Route', failure('error 4'))).toBe('Route (+1 since the last alert)');
    });

    it('forgets the oldest error instead of growing without limit', () => {
        const gate = createAlertGate({ maxPerMinute: 0 }, clock().now);
        gate.admit('Route', failure('first'));
        for (let i = 1; i < MAX_REMEMBERED; i++) gate.admit('Route', failure(`order ${i} failed`));
        expect(gate.admit('Route', failure('first'))).toBeNull();
        for (let i = 0; i < MAX_REMEMBERED; i++) gate.admit('Route', failure(`cart ${i} failed`));
        expect(gate.admit('Route', failure('first'))).toBe('Route');
    });

    it.each([[false], [{ dedupeWindowMs: 0, maxPerMinute: 0 }]] as const)('sends everything with notify: %p', (notify) => {
        const gate = createAlertGate(notify, clock().now);
        for (let i = 0; i < 50; i++) expect(gate.admit('Route', failure('down'))).toBe('Route');
    });

    it('accepts a stack that is not text', () => {
        expect(createAlertGate().admit('Promise Error', { message: 'x', stack: 42 as any })).toBe('Promise Error');
    });
});

describe('alerts of an app in trouble', () => {
    const realFetch = globalThis.fetch;
    afterEach(() => { globalThis.fetch = realFetch; });

    it('answers every request and sends one alert per channel', async () => {
        const sent: string[] = [];
        globalThis.fetch = (async (url: any) => { sent.push(new URL(String(url)).hostname); return new Response('ok'); }) as any;
        const quiet = [spyOn(console, 'error').mockImplementation(() => {}), spyOn(console, 'log').mockImplementation(() => {})];

        const shazam = shazamFactory({
            api: { name: 'Test', version: 1 },
            slack: { urlHook: 'https://slack.test/hook', channel: 'alerts' },
            telegram: { botToken: 'fake', chatId: '1' },
            discord: { webhookUrl: 'https://discord.test/hook' },
        });
        const app = express();
        app.use(shazam.log);
        app.get('/', () => { throw new Error('database is down'); });
        app.use(shazam.exception);
        const statuses = [];
        for (let i = 0; i < 20; i++) statuses.push((await request(app).get('/')).status);
        quiet.forEach((spy) => spy.mockRestore());

        expect(new Set(statuses)).toEqual(new Set([500]));
        expect(sent.sort()).toEqual(['api.telegram.org', 'discord.test', 'slack.test']);
    });
});
