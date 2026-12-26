// Query strings carry credentials (?token=, OAuth ?code=) and personal data. Logs and chat channels keep them
// for a long time and show them to more people than the app does, so their values are masked by default.
const MASK = '[REDACTED]';

const SENSITIVE_KEYS = [
    'token', 'accessToken', 'refreshToken', 'idToken', 'authToken', 'jwt', 'session', 'sessionId', 'code',
    'apiKey', 'key', 'secret', 'clientSecret', 'signature', 'sig', 'auth', 'authorization',
    'password', 'passwd', 'pass', 'pwd', 'senha', 'email', 'cpf',
];

// access_token, access-token and accessToken are the same key.
const normalize = (key: string): string => key.toLowerCase().replace(/[-_]/g, '');
const DEFAULT_KEYS = new Set(SENSITIVE_KEYS.map(normalize));

const decode = (text: string): string => {
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
};

const isSensitive = (rawKey: string, extra: string[]): boolean =>
    // user[password]=x is parsed as a nested object by Express: check every part of the name.
    decode(rawKey).split(/[[\].]+/).filter(Boolean).map(normalize)
        .some((part) => DEFAULT_KEYS.has(part) || extra.some((key) => normalize(key) === part));

/** The path as requested, with the values of sensitive query parameters masked. `redact: false` turns it off. */
export const redactPath = (originalUrl: string, options?: any): string => {
    const url = String(originalUrl);
    const start = url.indexOf('?');
    if (start === -1 || options?.redact === false) return url;

    const path = url.slice(0, start);
    const query = url.slice(start + 1);
    if (!query) return url;
    if (options?.redact?.queryAll) return `${path}?${MASK}`;

    const extra: string[] = options?.redact?.queryKeys ?? [];
    const pairs = query.split('&').map((pair) => {
        const equals = pair.indexOf('=');
        if (equals === -1 || equals === pair.length - 1) return pair;
        const key = pair.slice(0, equals);
        return isSensitive(key, extra) ? `${key}=${MASK}` : pair;
    });
    return `${path}?${pairs.join('&')}`;
};

/** Full URL of the request for logs and alerts, already masked. */
export const requestUrl = (req: any, options?: any): string =>
    `${req.protocol}://${req.headers['host']}${redactPath(req.originalUrl, options)}`;
