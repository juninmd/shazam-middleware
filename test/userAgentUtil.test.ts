import { describe, it, expect } from 'bun:test';
import checkBrowser, { describeBrowser } from '../bin/util/userAgentUtil';

describe('checkBrowser cache', () => {
    it('reuses the parsed result for repeated user-agents', () => {
        const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
        const first = checkBrowser(ua);
        expect(checkBrowser(ua)).toBe(first);
        expect(describeBrowser(first).agent).toMatch(/^chrome 120/);
    });

    it('parses and caches PostmanRuntime without the regex parser', () => {
        const ua = 'PostmanRuntime/7.1';
        const first = checkBrowser(ua);
        expect(first).toEqual({ mobile: false, name: 'PostmanRuntime', version: '7.1' });
        expect(checkBrowser(ua)).toBe(first);
    });

    it('describes an empty user-agent as Unknown', () => {
        expect(describeBrowser(checkBrowser(undefined))).toEqual({
            agent: 'Unknown',
            os: 'Unknown',
            mobile: 'NO',
        });
    });
});
