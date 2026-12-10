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

## Initial PostgreSQL migration

The initial migration follows architecture v1.4 §§5 and 7 and Annex A. It uses the [reviewed ERD in PR #45](https://github.com/epahubb/EpaDash/pull/45) as its baseline. It creates 15 tables covering accounts, customer and rider profiles, business clients, administrators, roles and permissions, rider verification, delivery requests, rider assignments, and pickup and drop-off snapshots. It also creates pricing rule versions and quotes because a delivery request requires an accepted quote in the ERD.

Run from `backend/` after configuring `.env` and starting PostgreSQL.

```powershell
npm.cmd run db:validate
npm.cmd run db:migrate
npm.cmd run db:status
npm.cmd run db:generate
```

`db:migrate` applies the version-controlled migration. A second run against the same database should report that there are no pending migrations. Use reviewed migrations with a direct PostgreSQL connection for deployments. In staging and production, run with `NODE_ENV=production` and supply `MIGRATION_DATABASE_URL` for the migration role's direct PostgreSQL connection. Use Prisma CLI options `sslmode=require&sslaccept=strict` and specify the trusted certificate with sslcert where required. Local Prisma commands can fall back to `DATABASE_URL`. The production CLI requires its dedicated URL for database commands. Client generation works in production build environments without a database URL. The API reads `DATABASE_URL` for its own runtime role. Supply each credential only to the process that needs it.

### Integrity and scope

The SQL migration includes foreign keys, a unique public delivery reference, one delivery per quote, exactly one customer or business owner, a match between the delivery and quote owner and placing account, and address purpose and coordinate checks. The accepted quote, owner and placing account are immutable after booking. Ordinary deletes cannot release a delivery's quote claim. Rider verification decisions are append-only. Assignment history records the rider, delivery and assigning administrator, allows one active row per delivery and rider, and retains closed assignments. Identity, ownership, verification history, dispatch and quote expiry have indexes documented by the ERD. Additional indexes support lookups and foreign-key checks.

The follow-up integrity migration preserves each issued quote's pricing rule, input snapshot, amount, currency and validity window. A changed route, parcel or quoted price requires a new quote. It also preserves the delivery reference used by clients. The foundational table definitions and the original migration remain available for upgrades from the original schema. Pricing rule versions preserve the calculation basis of past quotes. Publish a new version to change its rule, currency, effective date, or configuration. The earlier version can be retired without changing its stored terms.

The initial schema establishes persistent records. The later booking operation will use a transaction to verify quote expiry and actor authority and write the delivery, both snapshots, parcel, and initial history together. The dispatch service will check rider eligibility and staff permissions and commit reassignment with its shipment event. Parcel, shipment status history, payment collection, and notifications belong to follow-on migrations and services. A live health response proves connectivity. It does not certify the presence of the application tables.

### Role and permission seed ownership

The initial schema creates the role and permission tables. TSK-2026-0163 owns the idempotent seed for the four authentication roles and the initial administrator provisioning permission. It applies that seed through its authentication migration. Later feature migrations own their approved permissions and grants. Run the SQL integrity fixture only on a disposable database. It rolls back all fixture records.

### Replay on a disposable database

Use a new local database name for each replay. The SQL check rolls its sample data back. The database and schema persist for inspection.

```powershell
$testDb = 'epadash_test_' + ([guid]::NewGuid().ToString('N')).Substring(0, 8)
docker compose exec -T db createdb -U epadash $testDb
$previousUrl = $env:DATABASE_URL
$previousMigrationUrl = $env:MIGRATION_DATABASE_URL
try {
    $env:DATABASE_URL = "postgresql://epadash:epadash_local_only@127.0.0.1:5433/$($testDb)?schema=public"
    $env:MIGRATION_DATABASE_URL = $env:DATABASE_URL
    npm.cmd run db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'Migration failed' }
    Get-Content -Raw tests/initial-schema.sql | docker compose exec -T db psql -X -U epadash -d $testDb -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Integrity checks failed' }
    npm.cmd run db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'Repeat migration failed' }
    npm.cmd run db:status
} finally {
    $env:DATABASE_URL = $previousUrl
    $env:MIGRATION_DATABASE_URL = $previousMigrationUrl
}
```

The checks verify role grants, append-only rider verification, one current assignment per rider and delivery, retained reassignment history, and multiple bookings for a customer or business. They reject owner mismatches, quote replacement, invalid foreign keys, duplicate references and quote claims, invalid address purpose and coordinates, and invalid currency, amount and quote expiry. The suite rejects renumbering an existing delivery, changing issued quote terms, and changing stored rate versions. It verifies that publishing a replacement version and retiring the original preserves an existing booking’s calculation basis.

Fresh PostgreSQL 16 migration, SQL integrity checks, and Prisma schema comparison passed. A second deployment reported no pending migrations. The upgrade check started with the two previous migrations applied and an existing booking. It preserved the booking reference, price and pricing rule version and passed the integrity suite. Both paths used MIGRATION_DATABASE_URL. Production database commands rejected missing credentials and insecure TLS settings. A disposable TLS run rejected an untrusted certificate and completed the migration sequence with the trusted certificate.
