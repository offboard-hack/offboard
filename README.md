# Offboard

HR platform for employee offboarding, career transition, and benefit management.

## Try it

Open [off-board.xyz](https://off-board.xyz) and click **Ver o portal por dentro**, or go straight to [app.off-board.xyz/demo](https://app.off-board.xyz/demo). You are looking at the real HR portal of **Empresa Demo**, already filled with offboardings, equipment, feedback and a team. From the banner at the top, **Ver portal do colaborador** opens the real portal of Marina Lopes, a departing employee with a scored résumé, AI suggestions, job preferences and applications ([app.off-board.xyz/demo/colaborador](https://app.off-board.xyz/demo/colaborador)).

There is nothing to sign in to. The demonstration is public and read-only: every screen, form and button is there, and anything that would change data is refused by the API. To use the product with your own data, create an organization at `/cadastro`.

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
- **Automation.** Rules react to case events (a task or an equipment item changing status) and to schedules. Scheduled rules are evaluated on the same 5-minute tick against the São Paulo clock: a rule runs when its cron expression matches a minute of the slot that just ended. Actions update tasks and equipment, send e-mail through the configured sender, post to Slack with the organization's stored credential, call a webhook, or check the case's tracked shipments on Correios. The request that triggered a rule waits for its actions, each bounded by a 10-second timeout.
- **Request flow, HR opens a case.** Browser, Worker, SSR loader, in-process `GET /api/offboardings/:id`, the `permit` guard resolves the session and its ability, repository, PostgreSQL through Hyperdrive.

## Prerequisites

- **Node.js >= 22.18** (see `engines` in `package.json`)
- **Docker**, for the bundled PostgreSQL 16 with pgvector, or your own **PostgreSQL 16** with the **pgvector** extension
- **npm 10.9+** (ships with Node 22)

## Quickstart

One command prepares everything, with no account on any external service:

```bash
npm ci
npm run setup   # creates .env with a random secret, starts PostgreSQL in Docker, migrates and seeds
npm run dev     # API on http://localhost:3001, web app on http://localhost:5173
```

`npm run setup` is safe to run again: it keeps an existing `.env`, and skips Docker when `POSTGRES_URL` points at your own database.

### What works without external services

Everything in the HR portal and the collaborator portal runs locally. The integrations are optional and each one falls back on its own:

| Service                                          | Without it                                                                                    | To turn it on                                            |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Resend / Cloudflare Email                        | Sign-in codes and automation e-mails are printed in the API log (`EMAIL_PROVIDER=console`)    | `RESEND_API_KEY`, `AUTH_EMAIL_FROM`                      |
| Anthropic (or AI Gateway)                        | Résumé reading, scoring and tailoring answer 503 with a message; the rest of the portal works | `ANTHROPIC_API_KEY` or `AI_GATEWAY_API_KEY`              |
| AbacatePay                                       | Co-pay checkout answers 503; plans and spending still show                                    | `ABACATEPAY_API_KEY`, `ABACATEPAY_WEBHOOK_SECRET`        |
| Cloudflare Workers AI                            | Job matching uses text search; semantic candidate search answers 503                          | Deploy to Workers                                        |
| Cloudflare R2                                    | Résumé files are stored in `.data/resumes` (set by `npm run setup`)                           | Deploy to Workers with `OFFBOARD_RESUMES_BUCKET`         |
| Browserbase, Turnstile, Slack, Correios tracking | AI Apply, captcha, Slack actions and package tracking are off                                 | See [apps/api/README.md](apps/api/README.md#run-locally) |

On start, the API logs each optional integration that is off, what that disables and which variable turns it on, so nothing fails silently.

`npm run smoke -- <url>` checks a running deployment end to end: API health, a database read through the API, the sign-in page, both demo portals rendered on the server, and the security headers. CI runs it on every pull request against the Node build (API + `apps/web/server.node.ts`, outside Cloudflare) and after every production deploy against `app.off-board.xyz`, so a break in either runtime fails loudly.

To run outside Cloudflare in production, on Node or Docker Compose, see [docs/self-hosting.md](docs/self-hosting.md).

### Step by step

`npm run setup` runs these steps. Run them yourself to change one:

```bash
cp .env.example .env                  # then set BETTER_AUTH_SECRET: openssl rand -hex 32
docker compose up -d --wait postgres  # PostgreSQL 16 with pgvector on 127.0.0.1:5432
npm run migrate -w @offboard/db
npm run seed -w @offboard/db
npm run dev
```

**See it locally.** Open `http://localhost:5173/demo` for the read-only demonstration of the HR portal and `http://localhost:5173/demo/colaborador` for the collaborator portal. Both show the demo organization, which the local API recreates on every start, and save nothing. To sign in and change data, request a code at `/entrar` as a seeded user such as `beatriz.castro@offboard.com` and copy it from the API log: with `EMAIL_PROVIDER=console` the API prints e-mails instead of sending them. To sign in as a collaborator, open a case in the HR portal, save an e-mail under **Área do colaborador**, and request a code with it at `/colaborador/entrar`.

**Without Docker.** Create the database yourself and point `POSTGRES_URL` in `.env` at it:

```bash
createdb offboard
psql offboard -c 'CREATE EXTENSION IF NOT EXISTS vector;'
```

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

| Variable             | Description                                                                |
| -------------------- | -------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`  | Enables AI features (résumé analysis, job matching)                        |
| `RESUME_STORAGE_DIR` | Directory for résumé files on Node (`npm run setup` sets it; prod uses R2) |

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

## Public demonstration

The demonstration shows a separate organization, `Empresa Demo` (id `00000000-0000-4000-8000-00000000de00`, slug `offboard-demo`), to anyone, without a session.

- **Data.** `apps/api/src/features/demo/organization.ts` deletes every row of that organization and recreates it from the dev fixtures in `packages/db/src/demo.fixture.ts`. Dates are shifted so the fixtures always look current. Colleagues use `@demo.off-board.xyz` addresses, so they never collide with real people. Applications point at the newest open jobs already in the catalog, and the collaborator's two résumé versions point at the next ones; the reset never writes to `plans` or `jobs`. The demo collaborator's public résumé page (`/p/marina-lopes`) is published with her base résumé.
- **Reset.** The 5-minute background drain resets the organization once per São Paulo day. The local API server resets it on start.
- **Marker.** A request that carries the header `x-offboard-preview: 1`, or the query `?preview=1` for plain links such as the résumé PDF, is a preview request (`apps/api/src/shared/preview.ts`). A `GET` or `HEAD` is answered as the demo HR admin or the demo collaborator, looked up by their fixture e-mail and only while they belong to the demo organization. Any other method answers `403 { "error": "Indisponível na demonstração", "code": "demo" }` before a principal is resolved. The marker wins over a session: a signed-in visitor who sends it gets the demonstration, never their own organization.
- **No sign-in.** The demo organization has no sessions. `apps/api/src/features/auth/auth.ts` issues no code for a member or collaborator of the demo organization, and a session whose member or collaborator lands there stops resolving. As a second line, `portalAccess` (`apps/api/src/shared/access.ts`) refuses every write from a principal of the demo organization, and `talentAccess` (`apps/api/src/shared/talent-access.ts`) refuses any session on a demo-organization profile.
- **No side effects.** Reading the demonstration writes nothing: no collaborator profile is created or bridged, `GET /me/resume` never queues a résumé rescoring for the demo organization, and visits to its public résumé page are not counted. The automation engine runs e-mail, Slack and webhook actions of the demo organization as no-ops, and no sign-in code is ever e-mailed to a demo-organization address.
- **Reserved values.** Signup refuses the `offboard-demo` slug and the `demo@off-board.xyz` admin e-mail. No team can add a demo address, and the reset takes the collaborator address back from any other organization.
- **Web.** Everything under `/demo` is the demonstration. The router strips and restores the prefix (`apps/web/src/shared/lib/preview-path.ts`), so the portal routes, loaders and links are the same ones signed-in users get. Under `/demo` the API client sends the marker and no cookies, on the server and in the browser. Only the two portals are served there; any other path under `/demo` redirects to the same path without the prefix. `apps/web/src/app/preview-banner.tsx` shows the banner, the link to the other portal and a notice when a change is refused. Old `/entrar?demo=1` links redirect to `/demo`.

Known limits and risks:

- The demonstration is view-only, so flows that depend on a saved change stop at the refusal.
- Preview reads are anonymous and have no quota of their own beyond the platform's. Anyone can call every `GET` of the demo organization as often as the Worker allows.
- Each résumé PDF download is rendered on request, which costs CPU on every call. Repeated downloads from `/demo` are not cached or limited.
- Sessions that the old demo account had issued stop resolving, so anyone still signed in to the demo organization is signed out at their next request.

## Security

- **No secrets in the repository.** CI scans the full git history with gitleaks on every pull request and fails on high or critical advisories in the packages that ship. Secrets live on the Worker.
- **Every route is guarded unless it is public by design.** The public ones are health, sign-in, signup, public résumé pages, the demo and candidate search, and webhooks that verify a secret or signature. Every other route declares a guard (`permit`, `talent` or `machine`) that resolves the session and the caller's organization, and repositories scope their queries to it.
- **Sign-in.** One-time codes allow 3 attempts each and 5 requests per 15 minutes per address. Requests that change data must come from the app's own origin, with no exception for other clients, and a collaborator session cannot be replayed against the HR portal.
- **Public endpoints are metered.** Signup, the public résumé PDF, candidate search and contact, and the demo search each have a daily limit per visitor and a daily limit in total (`apps/api/src/shared/search-quota.ts`). A visitor over their own limit does not use up the shared one. Outside Cloudflare the visitor is not identified, so only the total applies.
- **Machine endpoints.** The scheduled endpoints need a bearer secret, compared in constant time. Slack events are verified by signature with a 5-minute replay window.
- **Response headers.** The Worker adds `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy` and a baseline `Content-Security-Policy` (`frame-ancestors 'none'; base-uri 'self'; object-src 'none'`) to every page and API response, and the landing host sends the same set from `apps/web/landing/_headers`. The policy does not restrict scripts or styles yet: the server-rendered pages use inline scripts without nonces.
- **Uploads.** Résumés are capped at 5 MB, checked by content type signature and stored under server-generated keys.
- **Outbound requests.** Automation webhooks and job feeds only reach `https` addresses on public hostnames: no IP literals, ports, credentials or internal suffixes, and redirects are not followed. The check reads the URL and does not resolve DNS. With `NODE_ENV=development` the local server also allows loopback targets, which the scenario runner uses.
- **Database connections.** Connections to a hosted Supabase or Neon database always use TLS and verify the server certificate. Appending `sslmode=no-verify` to the connection string is the only way to skip verification, and it is a per-connection choice of whoever runs the command. Production reaches the database through Hyperdrive.
- **Public demonstration.** `/demo` needs no session and is read-only: the API refuses every write from it. [Public demonstration](#public-demonstration) explains what it can reach and what is blocked.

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

Everything runs on Cloudflare. The same app also runs on Node or Docker Compose; [docs/self-hosting.md](docs/self-hosting.md) explains how, and which Cloudflare service each fallback replaces. `.github/workflows/verify.yml` checks every pull request (format, lint, migrations, tests, both builds, secret scan and dependency audit) and deploys every push to `main` with `cf deploy` once `verify` passes.

| Host                | What it serves                                                                            | Source                                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `app.off-board.xyz` | One Worker: the SSR app (HR portal and collaborator app), the API under `/api` and assets | `apps/web/cloudflare.worker.ts`, `apps/web/cloudflare.config.ts`                                         |
| `off-board.xyz`     | A static Worker with the landing, the about page and a not-found page                     | `apps/web/src/features/landing`, `apps/web/landing/assemble.ts`, `apps/web/landing/cloudflare.config.ts` |

The landing links to the app host for sign-in, sign-up and the demonstration. `apps/web/landing/assemble.ts` builds the directory that is published on the landing host: the three pages, the images and font they use, `llms.txt`, `llms-full.txt`, the social image, and the host's own `robots.txt`, `sitemap.xml`, response headers and `/sobre` redirect from `apps/web/landing`. The `robots.txt` and `sitemap.xml` in `apps/web/public` are the app host's. It fails the deployment when a page references a file on its own host that is not part of that directory, and `apps/web/src/features/landing/site.test.ts` checks the same on every pull request. Schema migrations are applied to the production database before the code that needs them is merged. [apps/api/README.md](apps/api/README.md#deploy-a-cloudflare-preview) explains how to deploy a preview.

The Worker's bindings are declared in `apps/web/cloudflare.config.ts`. Secrets are set on the Worker and never stored in the repository.

| Binding      | Description                                  |
| ------------ | -------------------------------------------- |
| `HYPERDRIVE` | Cloudflare Hyperdrive for connection pooling |
| `RESUMES`    | R2 bucket for résumé storage                 |
| `AI`         | Workers AI binding for embeddings            |
| `EMAIL`      | Cloudflare Email Workers binding             |

## License

Proprietary — all rights reserved.
