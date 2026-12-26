<div align="center">

<img src=".github/assets/icon.svg" alt="" width="96" height="96" />

# shazam-middleware

**Express middleware that logs every request and alerts your team when an error happens.**<br/>
One line per request: method, status, URL, IP, response time, and browser.

[![Codacy Badge](https://api.codacy.com/project/badge/Grade/b0b7ea850b264e3cbd8c9e1b10e565c6)](https://app.codacy.com/gh/juninmd/shazam-middleware/dashboard)
[![NPM Version](https://img.shields.io/npm/v/shazam-middleware.svg)](https://npmjs.org/package/shazam-middleware)
[![NPM Downloads](https://img.shields.io/npm/dm/shazam-middleware.svg)](https://npmjs.org/package/shazam-middleware)
[![GitHub issues](https://img.shields.io/github/issues/juninmd/shazam-middleware.svg)](https://github.com/juninmd/shazam-middleware/issues)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<img src=".github/assets/screenshots/home.png" alt="Terminal with three request lines, 200, 404 and 500, and the alert that the Slack webhook received for the 500" width="860" />

</div>

> Add `shazam.log` and `shazam.exception` to your Express app, pass your Slack, Telegram, or Discord settings, and each request is logged while errors are sent to your channel.

The output above comes from `examples/local-alert.ts`: three requests, and one alert, for the 500. The webhook is a local server, so you can run it without a Slack account:

```bash
git clone https://github.com/juninmd/shazam-middleware.git
cd shazam-middleware
pnpm install --frozen-lockfile
bun examples/local-alert.ts
```

## What it does
* HTTP request logger: method, status code, URL, IP, response time, and browser, printed to the console.
* Error notifications on Slack, Telegram, or Discord when an error reaches the exception middleware, and when a process-level `uncaughtException` or `unhandledRejection` happens.
* JSON error responses with a developer message, a user message, the route, the date, and the stack trace. In production the developer message and the stack are left out of the response (see [`expose`](#configuration)); the console keeps the message, plus the stack for 5xx errors.

## Install
Requirements: [Express](https://www.npmjs.com/package/express) and [Bun](https://bun.sh/), or Node.js through [tsx](https://tsx.is/). The entry point is `app.ts`, and plain `node` refuses TypeScript inside `node_modules`.

```bash
bun add github:juninmd/shazam-middleware#master
```

> [!IMPORTANT]
> The version on npm is `0.1.2`, an older one written in JavaScript. It alerts on Slack only and depends on the deprecated `request` package. What this page describes is not published there yet.

## Configuration
Pass the options to the factory. Only the blocks for the channels you use are needed.

| Option | Purpose | Required | Default | Example |
|---|---|---|---|---|
| `api.name` | Application name in Slack messages | Slack only | none | `'My App'` |
| `api.version` | Application version in Slack messages | Slack only | none | `1` |
| `env` | Source of the `Environment` field in alerts (`NODE_ENV`) | no | `process.env` | `process.env` |
| `expose.stack` | Send `details.stack` in the error response | no | `false` when `NODE_ENV` is `production`, `true` otherwise | `true` |
| `expose.developerMessage` | Send `message.developerMessage` in the error response | no | `false` when `NODE_ENV` is `production`, `true` otherwise | `true` |
| `slack.urlHook` | Slack incoming webhook URL | Slack only | none | read from your environment |
| `slack.channel` | Channel name, without `#` | Slack only | none | `'alerts'` |
| `slack.botusername` | Bot display name | no | `Shazam` | `'Shazam'` |
| `slack.iconUrl` | Bot icon URL | no | a URL in `bin/api/slackApi.ts` that currently returns 404 | `'https://example.com/icon.png'` |
| `telegram.botToken` | Telegram bot token | Telegram only | none | read from your environment |
| `telegram.chatId` | Chat that receives alerts | Telegram only | none | `'-1000000000000'` |
| `discord.webhookUrl` | Discord webhook URL | Discord only | none | read from your environment |
| `discord.username` | Webhook display name | no | webhook default | `'Shazam'` |
| `discord.avatarUrl` | Webhook avatar URL | no | webhook default | `'https://example.com/avatar.png'` |
| `redact.queryKeys` | Extra query parameters to mask in logs and alerts | no | none | `['order_id']` |
| `redact.queryAll` | Mask the whole query string | no | `false` | `true` |

### Secrets in the URL
Tokens, passwords, OAuth codes, e-mails and similar query parameters are printed as `[REDACTED]` in the request log and in the Slack, Telegram and Discord alerts:

```text
[ShazaM] GET | 500 | http://localhost:4600/reset?token=[REDACTED]&page=2 | IP: 127.0.0.1 | Response: 9 ms | Browser: ?
```

Names match regardless of case, `_` and `-` (`access_token`, `accessToken`). The full list is in `bin/util/requestUrl.ts`. Pass `redact: false` to log the URL exactly as it was requested. Values in the path, the headers or the error message are not masked.

> [!WARNING]
> Webhook URLs and bot tokens are secrets. Read them from environment variables, as in the example below, and never commit them.

### Repeated errors
When a dependency goes down, every request fails with the same error. Only the first one is sent. The others stay in the console and are counted, and the next alert of that error, a minute later or more, says how many: `Route (+99 since the last alert)`. At most 20 alerts leave per minute, counting all errors.

Two errors are the same when the message, the status and the line of code that raised them are the same. If the error stops, the count is not sent.

```ts
shazamFactory({
    // ...
    notify: { dedupeWindowMs: 60_000, maxPerMinute: 20 } // the defaults; 0 turns one of them off, notify: false turns off both
});
```

### Slack
* Activate the Incoming Webhooks app on Slack to get your webhook URL: `https://{yourslackname}.slack.com/apps/A0F7XDUAZ-incoming-webhooks`
* Docs: https://api.slack.com/incoming-webhooks

### Telegram
* Create a bot with BotFather and copy its token into `telegram.botToken`.
* Send a message to the bot and use that conversation's id as `telegram.chatId` (group ids are negative).

### Discord
* In the target channel, create an Incoming Webhook and copy its URL into `discord.webhookUrl`.

### Retries
An alert that gets a 429, a 5xx or a network error is sent again, up to 3 attempts in total. The wait starts at 200 ms and doubles, and a `Retry-After` header is respected, up to 5 seconds. Change it with `retry: { attempts, baseDelayMs, maxDelayMs }`, or turn it off with `retry: false`.

## Usage
```ts
import express from 'express';
import shazamFactory from 'shazam-middleware';

const app = express();

const shazam = shazamFactory({
    slack: {
        urlHook: process.env.SLACK_WEBHOOK_URL!,
        channel: process.env.SLACK_CHANNEL!,
        iconUrl: process.env.SLACK_ICON_URL,
        botusername: process.env.SLACK_BOT_USERNAME
    },
    api: {
        name: 'My App',
        version: 1
    },
    // Add telegram: { botToken, chatId } and/or discord: { webhookUrl } to enable those channels.
});

// Process handlers for uncaughtException/unhandledRejection are registered by shazamFactory above.
app.use(shazam.log);

app.get('/error', (req, res) => {
    throw new Error('batata is not defined');
});

// Catch errors thrown by your routes.
app.use(shazam.exception);

app.listen(4600, () => {
    console.log('APP WORKS http://localhost:4600');
});
```

Output of the example above after `curl http://localhost:4600/error` (excerpt):

```text
[ShazaM] Handlers Activated
APP WORKS http://localhost:4600
[ShazaM] Common Error: batata is not defined
[ShazaM] GET | 500 | http://localhost:4600/error | IP: 127.0.0.1 | Response: 3 ms | Browser: ?
```

To report a handled error, pass an object with `message` and `statusCode` to `next()`:

```js
app.get('/error/next', (req, res, next) => {
    next({
        message: {
            userMessage: 'Hey, user! Don´t Worry',
            developerMessage: 'Hey Man! This is bad'
        },
        statusCode: 500
    });
});
```

## How it works
```mermaid
flowchart LR
  REQ["HTTP request"] --> LOG["logMiddleware.ts: log"]
  LOG --> ROUTES["Your routes"]
  ROUTES -->|"throw or next(err)"| EXC["exceptionMiddleware.ts: exception"]
  EXC --> RES["JSON error response"]
  EXC -->|"no statusCode or 5xx"| NOTIFY["slackApi.ts / telegramApi.ts / discordApi.ts"]
  LOG -->|"on response finish"| CONSOLE["console.log line"]
  PROC["uncaughtException / unhandledRejection"] --> HANDLER["commonHandler.ts"]
  HANDLER --> NOTIFY
```

* The request line is written when the response finishes (`on-finished`), so each request logs once, including failed ones. User-Agent parsing is cached in `bin/util/userAgentUtil.ts`.
* Notifications are sent with a plain `fetch` call in `bin/api/baseApi.ts` with a 10s timeout per attempt. A failed delivery is printed to the console and does not change the response. Telegram and Discord payloads are escaped and truncated to provider limits.
* `handler.ts` registers the process listeners when the factory runs, so no extra setup is needed.

## Develop
Requires pnpm and Bun (the tests use `bun:test`). `pnpm-lock.yaml` is the lockfile validated by CI.

```bash
pnpm install --frozen-lockfile     # installs the dependencies
bun test                           # runs every test
bun examples/local-alert.ts        # log lines and the alert, with a local webhook
```

> [!NOTE]
> Legacy `bun.lock` is still tracked and is not in sync with `package.json`; do not regenerate it without an owner decision. `yarn.lock` was refreshed to match `package.json` so SAST no longer flags its stale transitive dependencies.

## CI and security guardrails
All guardrails call the reusable workflows from `juninmd/base-actions@main`:

- `.github/workflows/validate.yml` — PR validation (lint, tests, audit, secret scan).
- `.github/workflows/security.yml` — git history secret scan on `push`.
- `.github/workflows/sast.yml` — TruffleHog, Trivy, Semgrep, and zizmor on `push` and manual dispatch.
- `.github/workflows/comments-scan.yml` — secret scan for issues, PRs, reviews, and comments (no scheduled cron).
- `.github/workflows/release-drafter.yml` — Release Drafter pinned by commit SHA (`v7`).

Every workflow declares top-level `permissions`, PR-triggered workflows set `concurrency`, and runner jobs set `timeout-minutes`.

## Known limitations
* Outside production, error responses carry `details.stack` and `message.developerMessage`, with file paths. They are left out only when `NODE_ENV` is `production` (from `env` or `process.env`), so set it on the server or pass `expose: { stack: false, developerMessage: false }`. A `userMessage` that you write is always sent.
* Notifications are sent only for errors with no status code or a 5xx status. Errors with 4xx status are logged but not sent.
* Telegram and Discord payloads are tested with a mocked `fetch`; live provider calls are not exercised in CI. Verify them with your own credentials before relying on them.
* The default Slack icon URL returns 404. Set `slack.iconUrl` to a URL you control.
* Logs go to the console only. Saving requests to a database is not implemented yet (MongoDB was under consideration).
* Lazy-request checks are not implemented yet.
* Tested with Express 5 only.

## License
[MIT](LICENSE).
