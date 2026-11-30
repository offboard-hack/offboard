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
  api-client   Generated Eden Treaty client
  access       Shared access-control helpers
  employee     Employee plan sync logic
  ui           Shared UI components
```

## Prerequisites

- **Node.js >= 22.18** (see `engines` in `package.json`)
- **PostgreSQL 16** with the **pgvector** extension
- **npm 10.9+** (ships with Node 22)

## Setup

```bash
# 1. Clone and install
git clone <repo-url>
cd offboard
npm ci

# 2. Create the database
createdb offboard
psql offboard -c 'CREATE EXTENSION IF NOT EXISTS vector;'

# 3. Set environment variables (see below)
cp .env.example .env   # or create manually

# 4. Run migrations
npm run migrate -w @offboard/db

# 5. Seed demo data
npm run seed -w @offboard/db

# 6. Start dev
npm run dev
```

This starts the API on `http://localhost:3001` and the web app on `http://localhost:5173`.

## Environment Variables

Create a `.env` file at the repo root (it is gitignored).

### Required

| Variable             | Description                                                                           |
| -------------------- | ------------------------------------------------------------------------------------- |
| `POSTGRES_URL`       | PostgreSQL connection string, e.g. `postgresql://user:pass@localhost:5432/offboard`   |
| `BETTER_AUTH_SECRET` | Random string (>= 32 chars) for session signing. Generate with `openssl rand -hex 32` |

### Optional (features degrade gracefully without these)

| Variable             | Description                                                      |
| -------------------- | ---------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`  | Enables AI features (résumé analysis, job matching, AI Apply)    |
| `RESEND_API_KEY`     | Enables email sending (sign-in links, invites, notifications)    |
| `AUTH_EMAIL_FROM`    | Sender address for auth emails (e.g. `noreply@your-domain.com`)  |
| `RESUME_STORAGE_DIR` | Local directory for résumé file storage (dev only; prod uses R2) |

The remaining secrets (`ABACATEPAY_API_KEY`, `BROWSERBASE_API_KEY`, `SLACK_SIGNING_SECRET`, `TURNSTILE_*`, `TRACKING_*`, etc.) are only needed in production or for specific integrations. See `apps/api/src/server.ts` for the full list.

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

## Testing

```bash
# All tests
npm test

# Single workspace
npm test -w @offboard/api
npm test -w @offboard/web
npm test -w @offboard/db

# Watch mode
npx vitest -w @offboard/api
```

Tests run against a real PostgreSQL database. Set `DATABASE_URL` (or `TEST_DATABASE_URL`) to a test database — the CI workflow uses `pgvector/pgvector:pg16` as a service container.

## Production

The API runs as a Cloudflare Worker. The web app is a Cloudflare Pages deployment. Pushes to `main` auto-deploy when configured.

Additional production bindings (set as Worker secrets):

| Binding      | Description                                  |
| ------------ | -------------------------------------------- |
| `HYPERDRIVE` | Cloudflare Hyperdrive for connection pooling |
| `RESUMES`    | R2 bucket for résumé storage                 |
| `AI`         | Workers AI binding for embeddings            |
| `EMAIL`      | Cloudflare Email Workers binding             |

## License

Proprietary — all rights reserved.
