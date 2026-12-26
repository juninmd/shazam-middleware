# AGENTS.md

shazam-middleware: an Express middleware that logs requests and sends error notifications to Slack, Telegram, and Discord. It is a library used inside other people's servers: it must never break or slow down a request.

## Stack

- TypeScript, Express. Tests: `bun test` with `supertest`.
- Runs from source (`app.ts`), without a build. Bun, or Node.js through `tsx`; plain `node` fails.
- Runtime dependencies: `browser-detect`, `on-finished`. HTTP goes through `fetch`; do not add a client.
- Package manager: pnpm (per the release directive). The repo also has `bun.lock` and `yarn.lock`; do not regenerate them without an owner decision.

## Commands

```bash
pnpm install --frozen-lockfile
bun test                       # the test script (package.json)
bun examples/local-alert.ts    # end to end, with a local server in place of Slack
```

## Structure

- `app.ts`: the middleware factory (`shazamFactory`). `handler.ts`: request handler.
- `bin/middleware/`: `exceptionMiddleware.ts` (error handling), `logMiddleware.ts` (request log).
- `bin/handler/commonHandler.ts`: listeners for `uncaughtException` and `unhandledRejection`, added when the factory runs.
- `bin/api/`: `baseApi.ts`, `slackApi.ts`, `telegramApi.ts`, `discordApi.ts`.
- `bin/util/`: attachments, `environment.ts`, `expose.ts` (what the error response shows), `ipUtil.ts`, `normalizeError.ts`, `truncate.ts`, `userAgentUtil.ts`.
- `test/`: tests for the app, the APIs, attachments, and environment handling.
- `examples/local-alert.ts`: demo behind the README image in `.github/assets/screenshots/`.

## Conventions

- Error handling is centralized in `bin/middleware/exceptionMiddleware.ts`.
- Never log secrets (webhooks, tokens), and keep them out of error messages. The Telegram URL contains the token.
- Do not change the `options` object of the caller: requests share it.
- A new alert field goes in all three channels, with their limits from `bin/util/truncate.ts`.
- Tests replace `fetch` or use a local server. Never call Slack, Telegram or Discord.
- Releases follow semantic versioning. `release-drafter` builds the release notes.
- Keep the code small and single-purpose, and document the purpose, inputs, and outputs of each module.

## Gotchas

- `logMiddleware.ts` is on every request path. Watch its latency when you change it.
- User-Agent parsing is a hot path. `bin/util/userAgentUtil.ts` caches results in a `Map`. Keep the eviction policy in mind before you change it.
- `.jules/bolt.md` has earlier performance notes from an agent. Read them before you touch the hot path.

<!-- base-actions-main-policy -->
## GitHub Actions — padrão obrigatório (@main)

- Referencie as actions internas sempre pelo branch, nunca por SHA:
  - `uses: juninmd/base-actions/<action>@main`
  - `uses: juninmd/base-actions/.github/workflows/<arquivo>.yml@main`
- Não fixe `@<sha>` em `juninmd/base-actions`: a atualização é centralizada no
  `main` e passa a valer no próximo run.
- PRs cujos checks não iniciam por billing/spending limit são mesclados pelo bot central
  `juninmd/base-actions/.github/workflows/auto-merge-billing-blocked.yml`.
  Para impedir o merge automático de um PR, aplique a label `do-not-merge`.
