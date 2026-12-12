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

## Public demonstration

The demonstration shows a separate organization, `Empresa Demo` (id `00000000-0000-4000-8000-00000000de00`, slug `offboard-demo`), to anyone, without a session.

- **Data.** `apps/api/src/features/demo/organization.ts` deletes every row of that organization and recreates it from the dev fixtures in `packages/db/src/demo.fixture.ts`. Dates are shifted so the fixtures always look current. Colleagues use `@demo.off-board.xyz` addresses, so they never collide with real people. Applications point at the newest open jobs already in the catalog; the reset never writes to `plans` or `jobs`.
- **Reset.** The 5-minute background drain resets the organization once per São Paulo day. The local API server resets it on start.
- **Marker.** A request that carries the header `x-offboard-preview: 1`, or the query `?preview=1` for plain links such as the résumé PDF, is a preview request (`apps/api/src/shared/preview.ts`). A `GET` or `HEAD` is answered as the demo HR admin or the demo collaborator, looked up by their fixture e-mail and only while they belong to the demo organization. Any other method answers `403 { "error": "Indisponível na demonstração", "code": "demo" }` before a principal is resolved. The marker wins over a session: a signed-in visitor who sends it gets the demonstration, never their own organization.
- **No sign-in.** The demo organization has no sessions. `apps/api/src/features/auth/auth.ts` issues no code for a member or collaborator of the demo organization, and a session whose member or collaborator lands there stops resolving. As a second line, `portalAccess` (`apps/api/src/shared/access.ts`) refuses every write from a principal of the demo organization, and `talentAccess` (`apps/api/src/shared/talent-access.ts`) refuses any session on a demo-organization profile.
- **No side effects.** Reading the demonstration writes nothing: no collaborator profile is created or bridged, and `GET /me/resume` never queues a résumé rescoring for the demo organization. The automation engine runs e-mail, Slack and webhook actions of the demo organization as no-ops, and no sign-in code is ever e-mailed to a demo-organization address.
- **Reserved values.** Signup refuses the `offboard-demo` slug and the `demo@off-board.xyz` admin e-mail. No team can add a demo address, and the reset takes the collaborator address back from any other organization.
- **Web.** Everything under `/demo` is the demonstration. The router strips and restores the prefix (`apps/web/src/shared/lib/preview-path.ts`), so the portal routes, loaders and links are the same ones signed-in users get. Under `/demo` the API client sends the marker and no cookies, on the server and in the browser. Only the two portals are served there; any other path under `/demo` redirects to the same path without the prefix. `apps/web/src/app/preview-banner.tsx` shows the banner, the link to the other portal and a notice when a change is refused. Old `/entrar?demo=1` links redirect to `/demo`.

Known limits: the demonstration is view-only, so flows that depend on a saved change stop at the refusal. Preview reads are anonymous and have no quota of their own beyond the platform's, and each résumé PDF download is rendered on request.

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
