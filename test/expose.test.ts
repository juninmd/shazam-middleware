import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import express from 'express';
import request from 'supertest';
import exceptionMiddleware from '../bin/middleware/exceptionMiddleware';

const api = { name: 'a', version: 1 };
const secret = 'connect ECONNREFUSED db.internal:5432 at /srv/app/db.ts';

const appWith = (options: any) => {
    const app = express();
    app.get('/x', () => { throw new Error(secret); });
    app.get('/handled', (_req, _res, next) => next({ statusCode: 422, message: { userMessage: 'Fill in the name', developerMessage: secret } }));
    app.use(exceptionMiddleware({ api, ...options }).exception);
    return app;
};

const spies: { mockRestore(): void }[] = [];
afterEach(() => spies.splice(0).forEach((spy) => spy.mockRestore()));

describe('what the client gets to read', () => {
    it('hides the stack and the developer message in production', async () => {
        const app = appWith({ env: { NODE_ENV: 'production' } });
        const { status, text, body } = await request(app).get('/x');
        expect(status).toBe(500);
        expect(text).not.toContain('db.internal');
        expect(text).not.toContain('/srv/app');
        expect(body.details).not.toHaveProperty('stack');
        expect(body.message).toEqual({ userMessage: expect.any(String) });
        expect(body.details.route).toContain('GET');
    });

    it('keeps the stack of a server error in the console', async () => {
        const log = spyOn(console, 'error').mockImplementation(() => {});
        spies.push(log);
        const app = appWith({ env: { NODE_ENV: 'production' } });
        await request(app).get('/x');
        expect(log.mock.calls.flat().join('\n')).toContain('expose.test.ts');
    });

    it('still sends the message written for the user', async () => {
        const { status, body } = await request(appWith({ env: { NODE_ENV: 'production' } })).get('/handled');
        expect(status).toBe(422);
        expect(body.message).toEqual({ userMessage: 'Fill in the name' });
    });

    it('keeps both outside production', async () => {
        const { body } = await request(appWith({ env: { NODE_ENV: 'development' } })).get('/x');
        expect(body.message.developerMessage).toBe(secret);
        expect(body.details.stack).toContain('expose.test.ts');
    });

    it('lets expose override each field in either direction', async () => {
        const shown = await request(appWith({ env: { NODE_ENV: 'production' }, expose: { stack: true } })).get('/x');
        expect(shown.body.details.stack).toContain(secret);
        expect(shown.body.message).not.toHaveProperty('developerMessage');
        const hidden = await request(appWith({ env: {}, expose: { stack: false, developerMessage: false } })).get('/x');
        expect(hidden.text).not.toContain('db.internal');
    });

    it('does not change the log or the alert', async () => {
        const sent: string[] = [];
        const log = spyOn(console, 'error').mockImplementation(() => {});
        const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (_url: any, init: any) => {
            sent.push(String(init.body));
            return new Response('ok');
        }) as any);
        spies.push(log, fetchSpy);
        const options = { env: { NODE_ENV: 'production' }, discord: { webhookUrl: 'https://discord.example.test/x' } };
        await request(appWith(options)).get('/x');
        expect(sent).toHaveLength(1);
        expect(JSON.parse(sent[0]).embeds[0].description).toContain('expose.test.ts');
        expect(log.mock.calls.flat().join(' ')).toContain(secret);
    });
});
