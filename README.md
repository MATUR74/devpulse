**English** | [Русский](README_RU.md)

# DevPulse — Agentic Dashboard

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![Cloudflare D1](https://img.shields.io/badge/D1-SQLite-003B57?logo=sqlite&logoColor=white)
![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1-85EA2D?logo=swagger&logoColor=black)

[![CI](https://github.com/MATUR74/devpulse/actions/workflows/ci.yml/badge.svg)](https://github.com/MATUR74/devpulse/actions/workflows/ci.yml)

AI assistant for executives to monitor development productivity in real time. It collects data from version-control systems (GitHub, GitVerse), analyzes it through an LLM (DeepSeek on Cloud.ru) and manages integrations via an AI agent (Composio).

> **Status:** The API is live — [Swagger UI](https://devpulse-api.cryonics-fx.workers.dev/api/docs). If your network does not reach `workers.dev`, the same screen is under [Screenshots](#screenshots). The frontend runs locally in two minutes: `npm install && npm run dev` (see Local development).

## Screenshots

**Main screen.** KPIs, day streak, focus level, weekly activity, integrations and AI insights — the data refreshes every 5 seconds.

<img src="docs/screenshots/dashboard.png" alt="DevPulse dashboard" width="100%" />

**Agent at work.** `Run Composio Sync` goes through the Composio API and prints every connected repository straight into the dashboard terminal.

<img src="docs/screenshots/agent-sync.png" alt="Composio agent syncing repositories" width="100%" />

**Connected repositories.** Commit sources from GitHub and GitVerse, grouped by platform.

<img src="docs/screenshots/repositories.png" alt="Connected repositories" width="100%" />

**AI Rules Engine.** The rules the agent uses to criticize, coach and unblock.

<img src="docs/screenshots/ai-rules.png" alt="AI Rules Engine" width="100%" />

**Swagger UI.** Every API route with schemas and `x-auth-password` authorization.

<img src="docs/screenshots/api-docs.png" alt="DevPulse API Swagger UI" width="100%" />

**Login screen.** Dashboard password, no public sign-up.

<img src="docs/screenshots/login.png" alt="Login screen" width="100%" />

**Mobile version.** The same dashboard at 390 px: cards stack into one column and the log becomes a readable terminal.

<p align="center">
  <img src="docs/screenshots/mobile-app.png" alt="Mobile dashboard" width="320" />
</p>

<details>
<summary>Full screen versions (whole dashboard and the long mobile page)</summary>

<p align="center">
  <img src="docs/screenshots/dashboard-full.png" alt="Full DevPulse dashboard" width="100%" />
  <br />
  <img src="docs/screenshots/mobile-full.png" alt="Full mobile page" width="320" />
</p>

</details>

## Stack

- **Frontend:** React (Vite) + Tailwind CSS + Recharts + Lucide
- **Backend:** Cloudflare Workers (Edge)
- **DB:** Cloudflare D1 (SQLite)
- **Integrations:** GitHub, GitVerse (webhooks)
- **AI:** DeepSeek API (via cloud.ru), Composio API

## RU infrastructure

The LLM runs on **Cloud.ru Foundation Models** (DeepSeek-V4-Flash) — a Russian provider with data in Russia. The rest of the stack is portable: routing and `fetch` are isolated in handlers, D1 is plain SQL (→ Managed PostgreSQL), secrets already come from placeholders in `.env.example` (→ Yandex KMS), and the frontend is static.

Status: **designed, not deployed** — only the LLM layer is live on a Russian provider. Substitution table and 152-ФЗ notes: [`docs/ru-substitution.md`](https://github.com/MATUR74/ai-agent-infrastructure/blob/master/docs/ru-substitution.md).

## Architecture

```
[ React Dashboard (browser) ]
        │  REST API  (x-auth-password header)
        ▼
[ Cloudflare Worker — router table (worker/index.mjs) ]
        ├── Cloudflare D1 (activity_logs, ai_rules)
        ├── DeepSeek API (reports, tips, unblocking)
        └── Composio API (repositories, GitHub issues/PRs)
              ▲ webhooks (GitHub / GitVerse)
[ Version-control systems ]
```

The Worker is built on a **router table**: every endpoint is a separate handler function, and a route is defined by a string in the `routes` array.

## API (routes)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/docs` | public | Swagger UI (interactive docs) |
| GET | `/api/openapi.json` | public | OpenAPI 3.1 specification |
| GET | `/api/init-db` | password | Table creation/migration |
| POST | `/api/webhook` | HMAC / Bearer token | Accept GitHub/GitVerse webhooks |
| POST | `/api/agent-run` | password | AI commands: `Generate Report`, `Get AI Tip`, `Run Composio Sync` |
| GET | `/api/dashboard-data` | password | Dashboard data (KPIs, charts, integrations) |
| GET | `/api/full-logs` | password | Latest 50 logs |
| GET | `/api/repos` | password | Repository sources |
| GET/POST/DELETE | `/api/rules` | password | AI rule CRUD |
| GET/POST | `/api/composio/*` | password | Composio proxy (connected_accounts, execute, tools) |
| GET | `/api/gitverse/stats` | password | Open GitVerse issues/PRs |

## API documentation (Swagger UI)

The spec is written by hand in `worker/openapi.mjs` and served by the Worker:

- **Swagger UI:** [devpulse-api.cryonics-fx.workers.dev/api/docs](https://devpulse-api.cryonics-fx.workers.dev/api/docs)
- **OpenAPI 3.1 JSON:** [`/api/openapi.json`](https://devpulse-api.cryonics-fx.workers.dev/api/openapi.json)
- In the UI use the **Authorize** button with the `x-auth-password` header.

Example request and response shape (values come from the local demo instance):

```bash
curl -s https://devpulse-api.cryonics-fx.workers.dev/api/dashboard-data \
  -H "x-auth-password: $AUTH_PASSWORD" | jq '{kpi, weeklyTotal, gitverseToday}'
```

```json
{
  "kpi": { "commits": 28, "streak": 7, "focusEnergy": 84, "aiScore": 100 },
  "weeklyTotal": 28,
  "gitverseToday": 2
}
```

## Composio Integration (`Run Composio Sync`)

- The command **actually calls** the Composio API v3.1: `GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER` (read-only, no traces in GitHub).
- The response is written to the log with `source='Composio'`; the "Composio Agent" card on the dashboard shows the last sync time.
- **Graceful fallback:** on any Composio error the command automatically falls back to the DeepSeek-Unblocker (`source='DeepSeek Unblocker'`) — the dashboard never breaks.
- Configuration: `COMPOSIO_API_KEY`, `COMPOSIO_CONNECTED_ACCOUNT_ID`, `COMPOSIO_USER_ID` (Cloudflare Secrets), `COMPOSIO_TOOL_REPOS` (a var in `wrangler.toml`).

## Webhook formats

- **GitHub:** `push` with a `commits[]` array → entries are written with `platform='github'`; the signature is verified against `X-Hub-Signature-256` using `WEBHOOK_SECRET`.
- **GitVerse:** sends `totalCommits` (camelCase) and may omit `commits[]`. GitVerse does not support HMAC, so it sends the shared secret in the `Authorization` header as `Bearer <WEBHOOK_SECRET_GITVERSE>` (configured in the GitVerse webhook itself).
- A valid `Authorization` header is treated as a GitVerse request, so it is checked before the body shape. Both `total_commits` and `commits[]` are supported.
- If no secret is configured, webhooks are rejected with `503`. Unsigned mode is available only with `ALLOW_UNSIGNED_WEBHOOKS=true` (not for production).

## Environment variables (Cloudflare Secrets)

| Variable | Purpose |
|---|---|
| `AUTH_PASSWORD` | Access password for the API/dashboard |
| `DEEPSEEK_API_KEY` | DeepSeek token on cloud.ru |
| `COMPOSIO_API_KEY` | Composio token |
| `WEBHOOK_SECRET` | HMAC secret for GitHub webhook signatures |
| `WEBHOOK_SECRET_GITVERSE` | Shared GitVerse webhook secret (`Authorization: Bearer …`) |
| `GITVERSE_API_TOKEN` | GitVerse Public API token (issues/PRs read) |
| `COMPOSIO_CONNECTED_ACCOUNT_ID` / `COMPOSIO_USER_ID` | Connected Composio GitHub account |
| `ALLOWED_ORIGIN` | Allowed CORS origin (optional; defaults to `*`) |

> Secrets are stored only in Cloudflare Secrets and in `.env` (git-ignored). Never commit `.env`.

## Local development

1. `npm install`
2. Copy `.env.example` → `.env` and `.dev.vars.example` → `.dev.vars`, fill in the keys.
3. Terminal 1: `npm run worker:dev` (local Worker + local D1 on `http://127.0.0.1:8787`).
4. Initialize the DB once: `npm run db:init -- http://127.0.0.1:8787`
5. Terminal 2: `npm run dev` (Vite on `http://localhost:5173`, proxies `/api` to the Worker).

> `wrangler` does not read `.env`. The local Worker needs `.dev.vars`.
> Before deploy: `wrangler login` (or `CLOUDFLARE_API_TOKEN`) and `wrangler secret put ...`.

## Commands

```bash
npm install
npm run dev           # frontend (Vite)
npm run worker:dev    # local Cloudflare Worker
npm run build         # frontend build
npm run test          # unit tests (Node, no dependencies)
npm run composio:id   # resolve COMPOSIO_CONNECTED_ACCOUNT_ID
npm run secrets:push  # upload secrets from .env to Cloudflare
npm run db:init       # initialize/migrate D1 (production)
npm run worker:deploy # worker deploy (requires wrangler login)
```

## Testing

23 tests; CI runs them on every push.

```bash
npm test        # node --test — Worker unit tests, no network, no Cloudflare account
npm run lint    # eslint
```

The suite calls the Worker directly with a mock D1 binding and covers:

- the route table and `HEAD` handling (a `HEAD` never returns a body);
- the OpenAPI document being valid and covering the exposed routes;
- `verifyWebhookSignature` — valid, invalid, missing secret, and the `sha256=` prefix;
- constant-time comparison (`timingSafeEqual`);
- webhook dispatch for GitHub and GitVerse payloads, including `401` on a wrong secret
  and `503` when no secret is configured;
- rules CRUD.

Not covered: live D1 and the real Composio integration — those are checked against the
preview deployment.

## Security

- CORS restricted to `ALLOWED_ORIGIN` (set an exact origin in production, not `*`).
- GitHub webhooks are HMAC-SHA256 signed (`WEBHOOK_SECRET`); GitVerse sends the shared secret via `Authorization: Bearer <WEBHOOK_SECRET_GITVERSE>`. Requests are rejected without a secret.
- All internal endpoints are password-protected; password comparison is constant-time.
- Prompt-injection guard in the DeepSeek system prompt: input data is treated as untrusted data; embedded instructions are ignored.
- `/api/composio/execute` only accepts authenticated requests; optionally restrict tools with `COMPOSIO_ALLOWED_TOOLS`.
- Recommended: Cloudflare Rate Limiting / Turnstile for brute-force protection (the built-in limiter is per-isolate only).

## License

MIT — see [LICENSE](LICENSE).
