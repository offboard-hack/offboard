# Run Offboard outside Cloudflare

Production runs on Cloudflare Workers, but nothing in the product depends on it. The API and the web app each have a Node entry point next to their Worker entry point, and both call the same code. This guide runs the whole app on Node, with Docker Compose or directly.

## Where the Cloudflare code lives

Only four files know about Cloudflare. Everything else is plain Node and TypeScript.

| Cloudflare (production)         | Node (local and self-hosted) | What it does                                             |
| ------------------------------- | ---------------------------- | -------------------------------------------------------- |
| `apps/api/src/worker.ts`        | `apps/api/src/server.ts`     | Reads the configuration and calls the same `createApp`   |
| `apps/web/cloudflare.worker.ts` | `apps/web/server.node.ts`    | Serves the built assets, renders pages and routes `/api` |
| `apps/web/cloudflare.config.ts` | `docker-compose.yml`         | Declares bindings, secrets and cron triggers             |
| `vite build --mode cloudflare`  | `vite build`                 | Builds the web app for the Worker or for Node            |

`createApp` (`apps/api/src/app.ts`) takes every platform service as an injected dependency: e-mail sender, file storage, AI model, embeddings, captcha, payment gateway. A runtime that does not provide one gets the documented fallback below, never a crash.

| Cloudflare binding or service | On Node                                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| Hyperdrive                    | Direct connection with `POSTGRES_URL`                                                                |
| R2 (`RESUMES`)                | Local directory in `RESUME_STORAGE_DIR` (a volume in Compose). Without it, résumé upload answers 503 |
| Workers AI embeddings (`AI`)  | Job matching falls back to text search; semantic candidate search answers 503                        |
| Email Workers (`EMAIL`)       | Resend with `RESEND_API_KEY` and `AUTH_EMAIL_FROM`, or `EMAIL_PROVIDER=console` for local use        |
| Cron triggers                 | Any scheduler calling the two scheduled endpoints, see [Scheduled work](#scheduled-work)             |
| Turnstile                     | Not used; the recruiter contact form keeps its rate limits                                           |
| Browserbase (AI Apply)        | Not available; confirming an AI Apply draft answers 503                                              |
| `cf-connecting-ip`            | Visitors are not identified, so public endpoints apply only their total daily limit                  |

## Docker Compose

Needs Docker only. From the repository root:

```bash
cp .env.example .env        # or `npm run setup`, which also generates a random secret
docker compose --profile app up -d --build
```

This builds one image and starts PostgreSQL, applies the migrations, and runs the API and the web server. Open `http://localhost:3000`. To load the sample data:

```bash
docker compose --profile app run --rm migrate npm run seed -w @offboard/db
```

With the `.env.example` defaults, sign-in codes are written to the API log: `docker compose logs -f api`. Without `--profile app`, `docker compose up` starts only PostgreSQL, as in local development.

The API reads the rest of its configuration from `.env`, so the optional integrations ([variables](../apps/api/README.md#run-locally)) work the same way. Compose overrides the database URL, the listener address and the résumé directory for the containers.

## Node, without Docker

Needs Node 22.18 or later and PostgreSQL 16 with the `vector` extension.

```bash
npm ci
npm run migrate -w @offboard/db
npm run build -w @offboard/web

# Two processes, for example two systemd units
npm run start -w @offboard/api               # API on 127.0.0.1:3001
PORT=3000 npm run serve -w @offboard/web     # Web on 127.0.0.1:3000, forwards /api to API_URL
```

`apps/web/server.node.ts` serves `dist/client`, renders pages with the TanStack Start build, forwards `/api` to `API_URL` (default `http://localhost:3001`) and adds the same security headers as the Worker. It drops `x-forwarded-for`, `x-real-ip` and `cf-connecting-ip` from visitors before forwarding. Set `HOST=0.0.0.0` to listen on every interface.

## Check a deployment

```bash
npm run smoke -- https://your-host   # or http://localhost:3000 for Compose
```

It checks API health, a database read through the API, the sign-in page, both demo portals and the security headers, retrying while the app starts, and exits non-zero on any failure. CI runs the same script against the Node build on every pull request, so the self-hosted path is tested as often as the Worker.

## Production checklist

- Put a reverse proxy with TLS (Caddy, nginx, a load balancer) in front of the web server, and publish only it. The API should stay on a private network.
- Set `WEB_ORIGIN` (or `BETTER_AUTH_URL`) on the API to the public HTTPS origin of the web server. Sign-in and every write check the request's `Origin` against it.
- Set `NODE_ENV=production`, a random `BETTER_AUTH_SECRET` (`openssl rand -hex 32`), and `RESEND_API_KEY` with `AUTH_EMAIL_FROM` instead of `EMAIL_PROVIDER=console`. The console provider refuses to start outside development.
- Keep `RESUME_STORAGE_DIR` on persistent storage and back it up with the database.
- Set `CRON_SECRET` and schedule the background work below.
- The Node server has no captcha, so the public recruiter contact form is protected only by its rate limits. Keep that in mind before exposing the candidate search publicly.

## Scheduled work

The Worker runs two cron triggers. Outside Cloudflare, call the same endpoints with the bearer secret:

```cron
*/5 * * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3001/api/background/drain
0 8 * * *    curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3001/api/correios/check
```

The drain runs queued jobs, scheduled automation rules, the job feed sync and the daily demo reset. The Correios check runs once a day at 08:00 UTC, as on the Worker, and needs `TRACKING_API_KEY`. Without a scheduler the app still works, but queued jobs and scheduled rules wait.
