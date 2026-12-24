// Webhook providers can answer 429/5xx or drop a connection transiently; retrying recovers the alert.
export interface RetryOptions {
    /** Total attempts, including the first call. Defaults to 3. */
    attempts?: number;
    /** Base delay for exponential backoff in milliseconds. Defaults to 200. */
    baseDelayMs?: number;
    /** Upper bound for any single wait in milliseconds. Defaults to 5000. */
    maxDelayMs?: number;
}

export interface RetryPolicy {
    attempts: number;
    baseDelayMs: number;
    maxDelayMs: number;
}

export const DEFAULT_ATTEMPTS = 3;
export const DEFAULT_BASE_DELAY_MS = 200;
export const DEFAULT_MAX_DELAY_MS = 5000;
const MAX_ATTEMPTS = 10;
const MAX_DELAY_MS = 60_000;

const clampInt = (value: unknown, fallback: number, min: number, max: number): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(value)));
};

/** Normalizes user-provided retry settings (false disables retries). */
export const resolveRetryPolicy = (retry?: RetryOptions | false): RetryPolicy => {
    if (retry === false) return { attempts: 1, baseDelayMs: 0, maxDelayMs: 0 };
    const attempts = clampInt(retry?.attempts, DEFAULT_ATTEMPTS, 1, MAX_ATTEMPTS);
    const baseDelayMs = clampInt(retry?.baseDelayMs, DEFAULT_BASE_DELAY_MS, 0, MAX_DELAY_MS);
    const maxDelayMs = clampInt(retry?.maxDelayMs, DEFAULT_MAX_DELAY_MS, 0, MAX_DELAY_MS);
    return { attempts, baseDelayMs, maxDelayMs };
};

/** Transient HTTP statuses worth retrying: 429 and 5xx. */
export const isRetryableStatus = (status: number): boolean =>
    status === 429 || (status >= 500 && status <= 599);

/** Parses Retry-After (delta-seconds or HTTP-date) into milliseconds, or undefined when invalid. */
export const parseRetryAfter = (header: string | null | undefined, nowMs: number = Date.now()): number | undefined => {
    if (!header) return undefined;
    const value = header.trim();
    if (!value) return undefined;
    if (/^\d+$/.test(value)) {
        const ms = Number(value) * 1000;
        return Number.isFinite(ms) ? ms : undefined;
    }
    const parsed = Date.parse(value);
    if (Number.isNaN(parsed)) return undefined;
    return Math.max(0, parsed - nowMs);
};

/** Delay before retry `failedAttempt` (1-based), honoring Retry-After when present. */
export const retryDelayMs = (policy: RetryPolicy, failedAttempt: number, retryAfterMs?: number): number => {
    if (retryAfterMs !== undefined) return Math.min(policy.maxDelayMs, Math.max(0, retryAfterMs));
    const backoff = policy.baseDelayMs * 2 ** Math.max(0, failedAttempt - 1);
    return Math.min(policy.maxDelayMs, backoff);
};
