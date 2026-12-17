# EpaDash backend

Node.js 24, TypeScript, Express, Prisma, PostgreSQL, Zod and Vitest implement the backend foundation described in [approved architecture v1.4](https://github.com/epahubb/EpaDash/pull/52).

## Local setup

Run these commands from the repository root in PowerShell. Docker Desktop must be using Linux containers. The Compose database is bound to the loopback interface and uses local development credentials.

```powershell
Set-Location backend
Copy-Item .env.example .env
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:up
npm.cmd run dev
```

In another terminal, check that the HTTP process is live and that it can query PostgreSQL.

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/v1/health
Invoke-RestMethod http://127.0.0.1:3000/api/v1/ready
```

Liveness returns HTTP 200 with `{"data":{"status":"ok"}}`. Readiness returns HTTP 200 with `{"data":{"status":"ready"}}` when PostgreSQL answers a query. Stop and restart the `db` service to observe HTTP 503 and then recovery. Use `npm.cmd run db:down` to stop Compose while preserving its local volume.

The [system health OpenAPI definition](docs/api/system-health.openapi.json) documents both routes and their response schemas.

The PostgreSQL host port is 5433 by default. If it is in use, update `POSTGRES_PORT` and the port in `DATABASE_URL` in `.env` together. To change the API port, update `PORT` and the URLs you use for checks. Set the deployment environment explicitly and inject credentials through the environment. Keep development Compose credentials local.

For production, supply the runtime PostgreSQL URL through the environment and include `sslmode=verify-full`. Use the database hostname on its certificate and configure its trusted CA where required. One Prisma pool serves the API process. Set `DB_POOL_MAX` (default 10) and `DB_STATEMENT_TIMEOUT_MS` (default 3000) to fit the environment's connection and statement budgets. Reserve headroom for all replicas, worker pools, and migration sessions.

This task covers the HTTP and database foundation in architecture §§2, 7 and 11. The deployment topology, release pipeline, domain modules and worker entry points belong to their implementation tasks. The API's readiness endpoint checks PostgreSQL. Configure ingress to use that probe and to stop routing traffic when a replica shuts down.

## Checks

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd start
```

Stop the development server before running the built server on the same port. Missing or invalid environment values cause startup to exit with the names of the invalid settings. Unknown routes return 404. The health routes reject unexpected query parameters with 400. HTTP errors carry `code`, `message`, `requestId` and optional validation details.

## Structure and repository

- `src/app.ts` builds the Express application. `src/server.ts` manages startup, logging and graceful shutdown.
- `src/config/`, `src/database/` and `src/middleware/` hold configuration, Prisma connectivity, request context and errors.
- `src/modules/` holds feature routes and services. The initial endpoints are scoped to system health and database readiness.
- `prisma/` contains the database configuration. `tests/` verifies the environment and HTTP foundation.
- Verify `origin` with `git remote -v`. The team repository is [epahubb/EpaDash](https://github.com/epahubb/EpaDash). Push the task feature branch and open a PR for review.

Use the request ID returned in `X-Request-Id` to correlate an HTTP error with structured logs. Request logs contain method, status and duration. They omit query strings, bodies and credentials.

## Foundation verification

On Node.js 24 with a local PostgreSQL 16 container, a clean npm install, Prisma generation, type check, and build passed. Nine HTTP and configuration tests cover success, failed readiness, request validation, unsupported charset and encodings, and safe error handling. The built server returned 200 for both health endpoints. Stopping PostgreSQL changed readiness to 503 while liveness remained 200, and restarting the container restored readiness to 200. The shutdown handler closed the server and database client successfully. Invalid configuration exited with status 1 and reported the invalid key without exposing its value.
