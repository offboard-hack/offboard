# Offboard

HR platform for employee offboarding, career transition, and benefit management.

## Try it

Open [off-board.xyz](https://off-board.xyz) and click **Testar com a conta demo**. You land in the HR portal of **Empresa Demo**, already filled with offboardings, equipment, feedback and a team. From the banner at the top, **Ver como colaborador** opens the portal of Marina Lopes, a departing employee with a scored résumé, AI suggestions, job preferences and applications.

Everyone shares the same demo company. It goes back to its original data once a day, so feel free to create and edit anything.

| Who          | E-mail                           | Code     |
| ------------ | -------------------------------- | -------- |
| HR (admin)   | `demo@off-board.xyz`             | `246810` |
| Collaborator | `colaborador.demo@off-board.xyz` | `246810` |

The buttons enter the code for you. Typing it on `/entrar` or `/colaborador/entrar` works too.

Blocked in the demo, because they reach the outside world or cost money: inviting people, team changes, integrations and automations, billing and checkout, AI Apply, deleting the account, and publishing a public résumé page or joining the public candidate search. Automation e-mails, Slack messages and webhooks run as no-ops, and no sign-in code is ever e-mailed to a demo address.

## Stack

| Layer                | Technology                                                                    |
| -------------------- | ----------------------------------------------------------------------------- |
| API                  | [Elysia](https://elysiajs.com) on Node.js (local) / Cloudflare Workers (prod) |
| Web                  | [TanStack Start](https://tanstack.com/start) + React + Tailwind CSS           |
| Database             | PostgreSQL 16 with [pgvector](https://github.com/pgvector/pgvector)           |
| ORM / Migrations     | [Drizzle](https://orm.drizzle.team)                                           |
| Monorepo             | npm workspaces + [Turborepo](https://turbo.build)                             |
| Linting / Formatting | [oxlint](https://oxc.rs) + [oxfmt](https://oxc.rs)                            |
| Git hooks            | [Lefthook](https://github.com/evilmartians/lefthook)                          |
| Tests                | [Vitest](https://vitest.dev)                                                  |
| AI                   | Anthropic Claude (résumé analysis, job matching, AI Apply)                    |
| Payments             | [AbacatePay](https://abacatepay.com) (co-pay billing)                         |
| Email                | [Resend](https://resend.com) (local) / Cloudflare Email Workers (prod)        |

## Workspaces

```
apps/
  api          Elysia API server + Cloudflare Worker entry
  web          TanStack Start SSR app (HR portal + collaborator app)

packages/
  db           Drizzle schema, migrations, seed
  api-client   Eden Treaty client typed from the API's App type
  access       Shared access-control helpers
  employee     Employee plan sync logic
  ui           Shared UI components
```

## Architecture

```mermaid
flowchart LR
  B["Browser: HR portal and collaborator app"] -->|"same-origin /api, session cookie"| E
  L["Landing: off-board.xyz (static Worker)"] -->|"links to the app; demo search over CORS"| E

  subgraph W["Cloudflare Worker: app.off-board.xyz"]
    E["Worker entry: fetch and scheduled"] -->|"/api paths"| API["Elysia API (apps/api)"]
    E -->|"other paths"| SSR["TanStack Start SSR (apps/web)"]
    SSR -->|"Eden client, in-process call"| API
    E -->|"cron: background drain, Correios check"| API
  end

  API -->|"Drizzle, one pool per request"| HD["Hyperdrive"] --> PG[("PostgreSQL 16 + pgvector")]
  API --> R2[("R2: résumé files")]
  API --> AI["Claude and Workers AI embeddings"]
  API <--> PAY["AbacatePay"]
  API --> MAIL["Cloudflare Email or Resend"]
  API <--> SL["Slack"]
  API --> EXT["Job feeds, Correios tracking, Browserbase, Turnstile"]
```

- **One deployable.** A single Cloudflare Worker (`apps/web/cloudflare.worker.ts`) serves the SSR app, the API and the static assets. The landing page is a second, static Worker. Locally the same API runs on Node (`apps/api/src/server.ts`, port 3001) behind the Vite dev proxy (port 5173).
- **Composition.** `apps/api/src/app.ts` wires the feature slices under `apps/api/src/features/<name>`, each with its own routes, validation, services and repository. Features never import each other: what one needs from another is injected by the composition. The Node and Worker entry points call the same `createApp`.
- **Contract.** The API exports only its `App` type. `@offboard/api-client` builds an Eden client from it, so the web app infers request and response types instead of redefining them.
- **Web layers.** Imports go from `app` through `features` and `entities` to `shared`. `npm run lint` enforces this, and the workspace boundaries, with `turbo boundaries` and a custom oxlint rule.
- **Data.** `packages/db` owns the schema, migrations and fixtures. Tenant tables carry `org_id`, and repositories take the caller's organization on every call.
- **Auth.** HR members and collaborators sign in with one-time codes (better-auth) and get separate sessions: a collaborator session cannot reach the HR portal. Permissions are CASL abilities from `@offboard/access`, enforced by the API and reused by the web app to hide what a role cannot do.
- **Background work.** A Postgres queue (`background_jobs`, claimed with `SKIP LOCKED`, with leases and retries) is drained every 5 minutes by a cron trigger. The same tick resets the demo organization once a day and syncs the job feeds.
- **Request flow, HR opens a case.** Browser, Worker, SSR loader, in-process `GET /api/offboardings/:id`, the `permit` guard resolves the session and its ability, repository, PostgreSQL through Hyperdrive.

## Prerequisites

- **Node.js >= 22.18** (see `engines` in `package.json`)
- **Docker**, for the bundled PostgreSQL 16 with pgvector, or your own **PostgreSQL 16** with the **pgvector** extension
- **npm 10.9+** (ships with Node 22)

## Setup

```bash
# 1. Clone and install
git clone <repo-url>
cd offboard
npm ci

# 2. Start PostgreSQL 16 with pgvector
docker compose up -d

# 3. Create your local configuration
cp .env.example .env

# 4. Run migrations
npm run migrate -w @offboard/db

# 5. Load sample data
npm run seed -w @offboard/db

# 6. Start dev
npm run dev
```

This starts the API on `http://localhost:3001` and the web app on `http://localhost:5173`.

**Sign in locally.** Open `http://localhost:5173/entrar?demo=1` to enter the demo organization, which the local API recreates on every start. To sign in as a seeded user such as `beatriz.castro@offboard.com`, request a code at `/entrar` and copy it from the API log: with `EMAIL_PROVIDER=console` the API prints e-mails instead of sending them.

**Without Docker.** Create the database yourself and point `POSTGRES_URL` in `.env` at it:

```bash
createdb offboard
psql offboard -c 'CREATE EXTENSION IF NOT EXISTS vector;'
```

**Worker-only features.** Semantic candidate search and AI Apply need Cloudflare bindings, so on the local Node server those endpoints answer 503 and job matching falls back to text.

## Environment Variables

`npm run dev`, `migrate`, `seed` and `scenario` load `.env` from the repository root (it is gitignored). A variable exported in the shell wins over the file.

### Required

| Variable             | Description                                                                           |
| -------------------- | ------------------------------------------------------------------------------------- |
| `POSTGRES_URL`       | PostgreSQL connection string, e.g. `postgresql://user:pass@localhost:5432/offboard`   |
| `BETTER_AUTH_SECRET` | Random string (>= 32 chars) for session signing. Generate with `openssl rand -hex 32` |

`migrate` and `seed` use `DATABASE_URL` when it is set and `POSTGRES_URL` otherwise.

### E-mail

The API needs one of these to start:

| Variables                                        | Description                                                                               |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `EMAIL_PROVIDER=console`, `NODE_ENV=development` | Local development, the `.env.example` default. Sign-in e-mails are written to the API log |
| `RESEND_API_KEY`, `AUTH_EMAIL_FROM`              | Sends real e-mail through Resend from a verified sender address                           |

### Optional (features degrade gracefully without these)

| Variable             | Description                                                      |
| -------------------- | ---------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`  | Enables AI features (résumé analysis, job matching)              |
| `RESUME_STORAGE_DIR` | Local directory for résumé file storage (dev only; prod uses R2) |

The remaining variables (`ABACATEPAY_API_KEY`, `SLACK_SIGNING_SECRET`, `TRACKING_*`, `TURNSTILE_*` and the Worker bindings) are only needed in production or for specific integrations. [apps/api/README.md](apps/api/README.md#run-locally) lists all of them.

## Commands

| Command                            | Description                                      |
| ---------------------------------- | ------------------------------------------------ |
| `npm run dev`                      | Start API + web in dev mode                      |
| `npm test`                         | Run all tests across workspaces                  |
| `npm run lint`                     | Type-check + oxlint across workspaces            |
| `npm run format`                   | Auto-format with oxfmt                           |
| `npm run format:check`             | Check formatting (CI)                            |
| `npm run build`                    | Build all workspaces                             |
| `npm run migrate -w @offboard/db`  | Apply pending migrations                         |
| `npm run generate -w @offboard/db` | Generate a new migration from schema changes     |
| `npm run seed -w @offboard/db`     | Seed the database with demo data                 |
| `npm run scenario -- <name>`       | Run an end-to-end scenario against the local API |

## Database

The project uses PostgreSQL 16 with pgvector for embedding-based search. Drizzle manages the schema and migrations.

**Migrations** live in `packages/db/drizzle/` and are applied in journal order. To create a new migration after changing the schema files in `packages/db/src/schema/`:

```bash
npm run generate -w @offboard/db
npm run migrate -w @offboard/db
```

**Seed** (`npm run seed -w @offboard/db`) wipes and refills the local database with the `Default` organization, plans, users, sample offboarding cases, talent profiles, résumés and jobs. Never run it against production.

## Demo account

The public demo is a separate organization, `Empresa Demo` (id `00000000-0000-4000-8000-00000000de00`, slug `offboard-demo`).

- **Data.** `apps/api/src/features/demo/organization.ts` deletes every row of that organization and recreates it from the dev fixtures in `packages/db/src/demo.fixture.ts`. Dates are shifted so the fixtures always look current. Colleagues use `@demo.off-board.xyz` addresses, so they never collide with real people. Applications point at the newest open jobs already in the catalog; the reset never writes to `plans` or `jobs`.
- **Reset.** The 5-minute background drain resets the organization once per São Paulo day. The local API server resets it on start.
- **Sign-in.** `generateOTP` in `apps/api/src/features/auth/auth.ts` returns the fixed code only for the demo HR address in the member audience and the demo collaborator address in the employee audience, and only while that member or grant belongs to the demo organization. Codes for demo-organization addresses are never e-mailed, and the demo addresses are exempt from the per-e-mail code cap. better-auth's per-IP limit (3 code requests per minute) still applies.
- **HR restrictions.** The demo member is `admin`, so every page renders, but `portalAccess` (`apps/api/src/shared/access.ts`) swaps in `createDemoAbility()` from `@offboard/access`: create and update offboardings, and every `GET` passes even where the route asks for `manage`, so pages like the automatic checklist and invoices load. Any other write answers `403 { "error": "Indisponível na conta demo", "code": "demo" }`. `inviteEmployee` never sends for the demo organization, and the demo collaborator's e-mail cannot be moved off its case.
- **Collaborator restrictions.** `talentAccess` (`apps/api/src/shared/talent-access.ts`) refuses AI Apply (create, confirm, run), plan checkout, co-pay and cancel, `DELETE /me`, search consent, `POST /me/resume/read` and `PATCH /me/page` for demo profiles. Paths are matched with trailing slashes removed.
- **Reserved values.** Signup refuses the `offboard-demo` slug and the `demo@off-board.xyz` admin e-mail. No team can add a demo address, and the reset takes the collaborator address back from any other organization.
- **Web.** `/entrar?demo=1` signs in automatically unless a session already exists. The landing links point there. `apps/web/src/app/demo-banner.tsx` shows the banner and the collaborator button.

Known limits: the demo profile shares one daily LLM quota, so one heavy visitor can use it up for everyone until the next reset. Testers behind a single IP share better-auth's code limit.

## Security

- **No secrets in the repository.** CI scans the full git history with gitleaks on every pull request and fails on high or critical advisories in the packages that ship. Secrets live on the Worker.
- **Every route is guarded unless it is public by design.** The public ones are health, sign-in, signup, public résumé pages, the demo and candidate search, and webhooks that verify a secret or signature. Every other route declares a guard (`permit`, `talent` or `machine`) that resolves the session and the caller's organization, and repositories scope their queries to it.
- **Sign-in.** One-time codes allow 3 attempts each and 5 requests per 15 minutes per address. Requests that change data must come from the app's own origin, and a collaborator session cannot be replayed against the HR portal.
- **Machine endpoints.** The scheduled endpoints need a bearer secret, compared in constant time. Slack events are verified by signature with a 5-minute replay window.
- **Response headers.** The Worker adds `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Strict-Transport-Security` and `Permissions-Policy` to every page and API response. There is no Content-Security-Policy yet.
- **Uploads.** Résumés are capped at 5 MB, checked by content type signature and stored under server-generated keys.
- **Outbound requests.** Automation webhooks and job feeds only reach `https` addresses on public hostnames: no IP literals, ports, credentials or internal suffixes, and redirects are not followed. The check reads the URL and does not resolve DNS. With `NODE_ENV=development` the local server also allows loopback targets, which the scenario runner uses.
- **Demo code.** The fixed sign-in code above is public on purpose. [Demo account](#demo-account) explains what it can reach and what is blocked.

## Testing

```bash
# Once: a separate database for the tests
docker compose exec postgres createdb -U offboard offboard_test
export TEST_DATABASE_URL=postgresql://offboard:offboard@localhost:5432/offboard_test
DATABASE_URL=$TEST_DATABASE_URL npm run migrate -w @offboard/db

# All tests
npm test

# Single workspace
npm test -w @offboard/api
npm test -w @offboard/web
npm test -w @offboard/db

# Watch mode
npm exec -w @offboard/api -- vitest
```

Tests run against a real PostgreSQL database and rebuild its schema, so give them their own database and never the one you develop on. The role must be able to create the `vector` extension, as the compose role can. Without `TEST_DATABASE_URL` the integration tests are skipped and the coverage threshold fails. The CI workflow uses `pgvector/pgvector:pg16` as a service container.

## Production

Everything runs on Cloudflare. `.github/workflows/verify.yml` checks every pull request (format, lint, migrations, tests, both builds, secret scan and dependency audit) and deploys every push to `main` with `cf deploy` once `verify` passes.

| Host                | What it serves                                                                            | Source                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `app.off-board.xyz` | One Worker: the SSR app (HR portal and collaborator app), the API under `/api` and assets | `apps/web/cloudflare.worker.ts`, `apps/web/cloudflare.config.ts`                                |
| `off-board.xyz`     | A static Worker with the landing page only                                                | `apps/web/src/features/landing/recolocacao/index.html`, `apps/web/landing/cloudflare.config.ts` |

The landing links to the app host for sign-in, sign-up and the demo, and `llms.txt` is served from the app host. Schema migrations are applied to the production database before the code that needs them is merged. [apps/api/README.md](apps/api/README.md#deploy-a-cloudflare-preview) explains how to deploy a preview.

The Worker's bindings are declared in `apps/web/cloudflare.config.ts`. Secrets are set on the Worker and never stored in the repository.

| Binding      | Description                                  |
| ------------ | -------------------------------------------- |
| `HYPERDRIVE` | Cloudflare Hyperdrive for connection pooling |
| `RESUMES`    | R2 bucket for résumé storage                 |
| `AI`         | Workers AI binding for embeddings            |
| `EMAIL`      | Cloudflare Email Workers binding             |

## License

Proprietary — all rights reserved.
