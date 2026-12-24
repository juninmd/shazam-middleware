import {
  isRetryableStatus,
  parseRetryAfter,
  resolveRetryPolicy,
  retryDelayMs,
  type RetryOptions,
} from '../util/retryPolicy';

export interface RequestOptions {
  url: string;
  method?: string;
  body?: any;
  headers?: Record<string, string>;
  json?: boolean;
  timeoutMs?: number;
  retry?: RetryOptions | false;
}

// Without a deadline a stuck webhook keeps the promise and its socket open forever.
const DEFAULT_TIMEOUT_MS = 10_000;
const USER_MESSAGE = 'Não conseguimos nos comunicar com alguma Api, tente novamente.';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export const requestApi = async (options: RequestOptions): Promise<any> => {
  if (typeof options?.url !== 'string' || !options.url) {
    throw {
      statusCode: 500,
      content: null,
      message: {
        developerMessage: 'Missing webhook URL',
        userMessage: USER_MESSAGE
      }
    };
  }

  const method = options.method || 'GET';
  const headers = { ...options.headers };
  let body: any = undefined;

  if (options.body) {
    if (options.json || typeof options.body === 'object') {
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json;charset=utf-8';
      }
      body = JSON.stringify(options.body);
    } else {
      body = options.body;
    }
  }

  const policy = resolveRetryPolicy(options.retry);
  let attempt = 0;

  while (true) {
    attempt++;

    let res: Response;
    let text: string;
    try {
      res = await fetch(options.url, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
      });
      text = await res.text();
    } catch (error: any) {
      if (attempt < policy.attempts) {
        await sleep(retryDelayMs(policy, attempt));
        continue;
      }
      // Network errors
      throw {
        statusCode: 500,
        content: error,
        message: {
          developerMessage: error?.message || 'Erro inesperado',
          userMessage: USER_MESSAGE
        }
      };
    }

    let parsed: any = text;
    try {
      if (res.headers.get('content-type')?.includes('application/json')) {
        parsed = JSON.parse(text);
      }
    } catch {
      // ignore
    }

    if (res.status >= 200 && res.status <= 299) {
      return parsed;
    }

    if (isRetryableStatus(res.status) && attempt < policy.attempts) {
      const retryAfter = parseRetryAfter(res.headers.get('retry-after'));
      await sleep(retryDelayMs(policy, attempt, retryAfter));
      continue;
    }

    throw {
      statusCode: res.status,
      content: parsed,
      message: {
        developerMessage: `HTTP Error ${res.status}: ${text}`,
        userMessage: 'Erro na chamada de Api! Tente outra vez.'
      }
    };
  }
};
