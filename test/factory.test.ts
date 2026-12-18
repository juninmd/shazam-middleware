import { describe, it, expect, spyOn } from 'bun:test';
import shazamFactory from '../app';

describe('shazamFactory', () => {
    it('does not mutate caller options when env is omitted', () => {
        const log = spyOn(console, 'log').mockImplementation(() => {});
        try {
            const options = Object.freeze({
                api: { name: 'a', version: '1' },
                slack: { urlHook: 'https://hooks.example.test/x' },
            });
            expect(() => shazamFactory(options)).not.toThrow();
            expect('env' in options).toBe(false);
        } finally {
            log.mockRestore();
        }
    });
});
