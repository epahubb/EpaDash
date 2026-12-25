# EpaDash backend

See [delivery booking and parcel management](docs/api/delivery-booking.md) for TSK-2026-0170 pricing configuration, routes, database changes and verification evidence.

See [business client registration and verification](docs/api/business-management.md) for TSK-2026-0169 application intake, certificate review, lifecycle operations and verification evidence.

See [account management and RBAC](docs/api/account-management.md) for TSK-2026-0164 setup, staff grants, verification workflows and acceptance evidence.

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

For TSK-2026-0158, fresh PostgreSQL 16 migration, SQL integrity checks, and Prisma schema comparison passed. A second deployment reported no pending migrations. The upgrade preserved the existing booking reference, price and pricing rule version. The checks used `MIGRATION_DATABASE_URL`. Production checks verified that migration commands reject missing credentials, insecure TLS settings and untrusted certificates, and succeed with a trusted certificate.

## Authentication and registration

Task TSK-2026-0163 adds the [authentication OpenAPI contract](docs/api/authentication.openapi.json). It defines the implemented authentication routes under `/api/v1/auth` and extends the frontend contract in [PR #44](https://github.com/epahubb/EpaDash/pull/44).

Architecture v1.4 §3.1 uses short-lived signed access tokens. The API verifies the signature, issuer, audience, token type, expiry and account and session claims. The PostgreSQL lookup enforces current account status and revocation. Clients send the token as issued and use `data.expiresInSeconds` for expiry.

### Account enrollment and sessions

| Flow | Expected behavior |
| --- | --- |
| Customer registration | `POST /register` requires name, email and password and stores a salted password hash on the pending account. Mailbox verification requires the owner to enter a password again. They may keep their original password or choose another, and the verified password replaces the pending hash. Someone who receives an unsolicited signup email can request a new link through `POST /resend-verification`. |
| Rider and business onboarding | `POST /register/rider` and `POST /register/business` require an active administrator with a separate `accounts:provision` grant and an invitation reason. The transaction records the actor, target, decision, reason and timestamp. The recipient sets their password while verifying their mailbox. A business invitation stores company and contact details separately and returns an empty `roles` array. The verified invitee can authenticate and submit a [certificate-backed business application](docs/api/business-management.md). Approval creates the active business, designates the account and grants the `business` role. |
| Administrator provisioning | A trusted operator runs the local provisioning command below. The administrator completes the same email invitation flow. |
| Login and session | `POST /login` returns a signed JWT access token and an opaque refresh token under `data`. Access normally expires in 15 minutes. Refresh expires 14 days after login. Refresh rotates both tokens. `POST /logout` revokes that session. `GET /me` requires a current access token and checks account status and current roles. |
| Verification and recovery | The resend and forgot-password endpoints respond with the same empty 202 for any valid email input. Verification challenges expire after 24 hours and reset challenges after 30 minutes. Successful redemption consumes the outstanding challenges for that purpose. Password reset revokes existing sessions. |

Apply migrations before starting the server. The authentication migrations create the session, challenge and provisioning audit records. The `account_provisioner` grant is assigned separately from the `admin` role. Passwords use salted scrypt hashes. Random tokens are stored as SHA-256 digests. Authentication endpoints reject inactive, suspended, and unverified accounts.

The enrollment migration marks eligible unverified accounts as requiring password setup. Email verification requires a new password and revokes any older sessions for the account. Users with an older verification link can request a replacement through `POST /resend-verification`.

The business invitation migration converts pending designations created by the previous local authentication version to invitation records and preserves established designations. PostgreSQL rejects the migration if an affected pending business is referenced by quotes or deliveries. Review those records before retrying.

### Email configuration and administrator bootstrap

Set `AUTH_ACCESS_TOKEN_SECRET` to 32 random bytes encoded as 64 hexadecimal characters in production. Supply the same environment-specific secret to each API instance. A local process without a configured value generates a temporary key, so its access tokens become invalid on restart. A still-valid refresh token can obtain a newly signed access token.

Set `AUTH_FRONTEND_URL`, `SMTP_HOST`, `SMTP_PORT`, and `SMTP_FROM` using the settings in `.env.example`. Set `SMTP_USER` and `SMTP_PASSWORD` together when the relay requires them. Use `SMTP_SECURE=true` for implicit TLS. Production requires HTTPS for the frontend and TLS on the mail transport. The frontend needs `/verify-email` and `/reset-password` pages that read the token from the URL fragment, clear the fragment, and POST the token to the corresponding API. New enrollment links carry `mode=set-password` so the verification screen requests a password.

Use the provisioning command only from a trusted operator shell with an authorised database connection and configured SMTP relay.

```powershell
$env:ADMIN_NAME = 'EpaDash Administrator'
$env:ADMIN_EMAIL = 'admin@example.test'
$env:ADMIN_PROVISIONED_BY = 'operator-id'
$env:ADMIN_CAN_PROVISION = 'true' # Set only for an administrator authorised to onboard accounts.
npm.cmd run auth:provision-admin
```

The command queues an email and logs the account ID, operator and grant decision. If the mail fails or the process stops before dispatch, use `POST /resend-verification`. For development without SMTP, use the injected sender in the integration tests. Login, recovery requests and verification resend use IP and normalised account limits. Configure shared enforcement and trusted proxy handling before scaling the API behind multiple instances.

### Frontend integration checklist

Use a local SMTP sink and test accounts. The paths below are relative to `/api/v1/auth`.

1. Submit `name`, `email` and `password` to `POST /register`. Expect `201` with `customer` in `data.roles`, then show the email confirmation prompt. Login should return `401` until verification succeeds.
2. Open the enrollment link. Read and clear the URL fragment, collect the password for `mode=set-password`, and send `verificationToken` and `password` to `POST /verify-email`. Expect `204`. A second submission of the same token should return `400`.
3. Log in with the verified account and use `data.accessToken` as the bearer credential for `GET /me`. Use `POST /refresh` with the current refresh token, then replace both tokens with the new pair. On logout, send the current refresh token to `POST /logout` and clear the client session. A subsequent `GET /me` with the revoked access token should return `401`.
4. Verify that `POST /forgot-password` and `POST /resend-verification` return `202` with an empty body for valid email input. For password reset, send `resetToken` and the replacement `password` to `POST /reset-password`. Expect `204` and sign in again with the new password.
5. For staff onboarding, use an administrator with `accounts:provision` and provide an invitation `reason`. Confirm that the recipient can accept the invitation and that a business invitee has no business role before approval. Confirm that an administrator who loses the grant receives `403` with the same session.

### Verification against disposable PostgreSQL

Use the same Docker Compose project and port configured during local setup. The test server captures emails in memory and performs real PostgreSQL operations. Create a distinct database for each run.

```powershell
$testDb = 'epadash_auth_test_' + ([guid]::NewGuid().ToString('N')).Substring(0, 8)
docker compose exec -T db createdb -U epadash $testDb
if ($LASTEXITCODE -ne 0) { throw 'Could not create the disposable database' }
$previousUrl = $env:DATABASE_URL
$previousMigrationUrl = $env:MIGRATION_DATABASE_URL
$previousAuthTestUrl = $env:AUTH_TEST_DATABASE_URL
try {
    $env:DATABASE_URL = "postgresql://epadash:epadash_local_only@127.0.0.1:5433/$($testDb)?schema=public"
    $env:MIGRATION_DATABASE_URL = $env:DATABASE_URL
    $env:AUTH_TEST_DATABASE_URL = $env:DATABASE_URL
    npm.cmd run db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'Migrations failed' }
    npm.cmd run test:auth
    if ($LASTEXITCODE -ne 0) { throw 'Auth tests failed' }
} finally {
    $env:DATABASE_URL = $previousUrl
    $env:MIGRATION_DATABASE_URL = $previousMigrationUrl
    $env:AUTH_TEST_DATABASE_URL = $previousAuthTestUrl
}
```

### Acceptance traceability

Test references below refer to named cases in [tests/auth.test.ts](tests/auth.test.ts).

| ID | Requirement and implementation | Verification | Status | Outstanding |
| --- | --- | --- | --- | --- |
| AUTH-01 | Customer registration in `routes.ts` and `service.ts` | Customer registration, duplicate email, and unsolicited registration cases | Verified | Frontend verification screen needs the password step. |
| AUTH-02 | Authorised rider enrollment in `routes.ts` and `service.ts` | Rider and business invitation case checks authorisation, profile creation and login | Verified | TSK-2026-0164 implements [rider verification](docs/api/account-management.md#access-and-workflow). |
| AUTH-03 | Authorised business invitation in `service.ts` | The invitation preserves company details and supports verified login while approval is pending | Verified | TSK-2026-0169 requires a registration certificate before new business approvals. |
| AUTH-04 | Login for all four roles in `service.ts` | Customer registration, invitation, invalid credentials and status cases | Verified | — |
| AUTH-05 | Logout and session invalidation in `service.ts` | Rotation, revoked-session replay and concurrent logout/refresh cases | Verified | — |
| AUTH-06 | Salted scrypt hashing and verification in `credentials.ts` | Stored hash check, successful login, wrong password and legacy password rejection | Verified | — |
| AUTH-07 | Signed access tokens in `access-tokens.ts` and token issuance, digest storage and rotation in `service.ts` | Signed claims, key verification, rotation, digest, expiry, concurrent logout and revoked-session cases | Verified | Production requires a shared signing key for API replicas. |
| AUTH-08 | Enumeration-resistant password recovery request in `routes.ts` and `service.ts` | Known and unknown addresses return the same response in the recovery case | Verified | — |
| AUTH-09 | Single-use password reset with session revocation in `service.ts` | Concurrent reset, purpose mismatch, old password and old session checks | Verified | — |
| AUTH-10 | Email verification and SMTP integration in `service.ts` and `email.ts` | Verification, resend and expiry cases plus local SMTP link check | Verified | Live provider delivery is pending relay credentials. |
| AUTH-11 | Bearer authentication middleware in `routes.ts` | Public profile roles, same-session provisioning grant revocation and account-status tests | Verified | — |
| AUTH-12 | Validation, error mapping and per-process IP and account limits in `routes.ts` | Invalid signup data, bad credentials, unusable opaque tokens, account recovery caps and logout after refresh throttling | Verified | Shared rate limits are needed for a multi-instance deployment. |
| AUTH-13 | Account status enforcement in `service.ts` | Unverified, inactive and suspended account cases at login, refresh and protected requests | Verified | — |

The branch passed 18 authentication tests on fresh PostgreSQL 16, an upgrade from TSK-2026-0158 and an upgrade from the prior authentication build. All three databases passed migration replay, Prisma schema comparison and the published SQL integrity suite. The prior-build fixture preserved an established designation and its grant, converted an early designation into a pending invitation, and retained the audit records. Nine foundation tests passed, and Redocly validated the two OpenAPI descriptions. A prior local SMTP sink run captured account setup and password reset links.
