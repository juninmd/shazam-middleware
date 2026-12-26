// One dependency down turns every request into the same alert: the channel fills up, and the provider answers 429
// and drops the alerts that matter. The gate sends the first one and counts the rest.
export interface NotifyOptions {
    /** The same error is not sent again within this time, in milliseconds. 0 sends all. Defaults to 60000. */
    dedupeWindowMs?: number;
    /** Alerts per minute, all errors together. 0 means no limit. Defaults to 20. */
    maxPerMinute?: number;
}

export interface AlertGate {
    /** The error type to show in the alert, with the number of repeats left out so far, or null to send nothing. */
    admit(errorType: string, error: { message: string; stack?: string; statusCode?: number }): string | null;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_PER_MINUTE = 20;
const MINUTE_MS = 60_000;
/** Messages with an id in the text are all different; the oldest entry leaves when this many are remembered. */
export const MAX_REMEMBERED = 500;

const nonNegative = (value: unknown, fallback: number): number =>
    typeof value === 'number' && value >= 0 ? value : fallback;

/** The message alone would join errors of different places. */
const keyOf = (errorType: string, error: { message: string; stack?: string; statusCode?: number }): string => {
    // A rejected promise can carry anything as `stack`.
    const stack = typeof error.stack === 'string' ? error.stack : '';
    const frame = stack.split('\n').find((line) => /^\s*at /.test(line)) ?? '';
    return [errorType, error.statusCode ?? '', error.message.slice(0, 300), frame.trim()].join('\n');
};

export const createAlertGate = (notify?: NotifyOptions | false, now: () => number = Date.now): AlertGate => {
    if (notify === false) return { admit: (errorType) => errorType };

    const windowMs = nonNegative(notify?.dedupeWindowMs, DEFAULT_WINDOW_MS);
    const maxPerMinute = nonNegative(notify?.maxPerMinute, DEFAULT_MAX_PER_MINUTE);
    const seen = new Map<string, { sentAt: number; skipped: number }>();
    let minute = { startedAt: -Infinity, sent: 0 };

    return {
        admit(errorType, error) {
            const time = now();
            const key = keyOf(errorType, error);
            const entry = seen.get(key) ?? { sentAt: -Infinity, skipped: 0 };
            // Written again so that the map keeps the most recent errors at the end.
            seen.delete(key);
            if (seen.size >= MAX_REMEMBERED) seen.delete(seen.keys().next().value!);
            seen.set(key, entry);

            if (time - entry.sentAt < windowMs) {
                entry.skipped++;
                return null;
            }
            if (time - minute.startedAt >= MINUTE_MS) minute = { startedAt: time, sent: 0 };
            if (maxPerMinute > 0 && minute.sent >= maxPerMinute) {
                if (minute.sent++ === maxPerMinute) console.log(`[ShazaM] ${maxPerMinute} alerts in a minute: the next ones stay in this console`);
                entry.skipped++;
                return null;
            }
            minute.sent++;

            const { skipped } = entry;
            entry.sentAt = time;
            entry.skipped = 0;
            return skipped === 0 ? errorType : `${errorType} (+${skipped} since the last alert)`;
        }
    };
};
