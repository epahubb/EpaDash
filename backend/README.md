# EpaDash backend

Node.js 24, TypeScript, Express, Prisma, PostgreSQL, Zod and Vitest implement the backend foundation described in [the architecture review](https://github.com/epahubb/EpaDash/pull/52).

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

On Node.js 24 with a local PostgreSQL 16 container, a clean npm install, Prisma generation, type check, and build passed. Eight HTTP and configuration tests cover success, failed readiness, request validation, unsupported charset and encodings, and safe error handling. The built server returned 200 for both health endpoints. Stopping PostgreSQL changed readiness to 503 while liveness remained 200, and restarting the container restored readiness to 200. The shutdown handler closed the server and database client successfully. Invalid configuration exited with status 1 and reported the invalid key without exposing its value.

## Initial PostgreSQL migration

The initial migration uses the [reviewed ERD in PR #45](https://github.com/epahubb/EpaDash/pull/45) as its baseline. It creates 15 tables covering accounts, customer and rider profiles, business clients, administrators, roles and permissions, rider verification, delivery requests, rider assignments, and pickup and drop-off snapshots. It also creates pricing rule versions and quotes because a delivery request requires an accepted quote in the ERD.

Run from `backend/` after configuring `.env` and starting PostgreSQL.

```powershell
npm.cmd run db:validate
npm.cmd run db:migrate
npm.cmd run db:status
npm.cmd run db:generate
```

`db:migrate` applies the version-controlled migration. A second run against the same database should report that there are no pending migrations. Use reviewed migrations with a direct PostgreSQL connection for deployments. Run the server with its own runtime credentials and configure migration credentials separately.

### Integrity and scope

The SQL migration includes foreign keys, a unique public delivery reference, one delivery per quote, exactly one customer or business owner, a match between the delivery and quote owner and placing account, and address purpose and coordinate checks. The accepted quote, owner and placing account are immutable after booking. Ordinary deletes cannot release a delivery's quote claim. Rider verification decisions are append-only. Assignment history records the rider, delivery and assigning administrator, allows one active row per delivery and rider, and retains closed assignments. Identity, ownership, verification history, dispatch and quote expiry have indexes documented by the ERD. Additional indexes support lookups and foreign-key checks.

The initial schema establishes persistent records. The later booking operation will use a transaction to verify quote expiry and actor authority and write the delivery, both snapshots, parcel, and initial history together. The dispatch service will check rider eligibility and staff permissions and commit reassignment with its shipment event. Parcel, shipment status history, payment collection, and notifications belong to follow-on migrations and services. A live health response proves connectivity. It does not certify the presence of the application tables.

### Replay on a disposable database

Use a new local database name for each replay. The SQL check rolls its sample data back. The database and schema persist for inspection.

```powershell
$testDb = 'epadash_test_' + ([guid]::NewGuid().ToString('N')).Substring(0, 8)
docker compose exec -T db createdb -U epadash $testDb
$previousUrl = $env:DATABASE_URL
try {
    $env:DATABASE_URL = "postgresql://epadash:epadash_local_only@127.0.0.1:5433/$($testDb)?schema=public"
    npm.cmd run db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'Migration failed' }
    Get-Content -Raw tests/initial-schema.sql | docker compose exec -T db psql -X -U epadash -d $testDb -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Integrity checks failed' }
    npm.cmd run db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'Repeat migration failed' }
    npm.cmd run db:status
} finally {
    $env:DATABASE_URL = $previousUrl
}
```

The checks verify role grants, append-only rider verification, one current assignment per rider and delivery, retained reassignment history, and multiple bookings for a customer or business. They reject owner mismatches, quote replacement, invalid foreign keys, duplicate references and quote claims, invalid address purpose and coordinates, and invalid currency, amount and quote expiry.

The initial migration and SQL checks passed on two independent fresh PostgreSQL 16 databases. The Prisma model-to-database diff found no drift on either database. A second deployment on each reported no pending migrations.

## Authentication and registration

Task TSK-2026-0163 adds the [authentication OpenAPI contract](docs/api/authentication.openapi.json). It defines the implemented authentication routes under `/api/v1/auth` and extends the frontend contract in [PR #44](https://github.com/epahubb/EpaDash/pull/44).

Architecture v1.4 §3.1 uses short-lived signed access tokens. The API verifies the signature, issuer, audience, token type, expiry and account and session claims. The PostgreSQL lookup enforces current account status and revocation. Clients send the token as issued and use `data.expiresInSeconds` for expiry.

### Account enrollment and sessions

| Flow | Expected behavior |
| --- | --- |
| Customer registration | `POST /register` takes name and email. It accepts the earlier password field for client compatibility and ignores its value. The customer proves mailbox ownership and chooses their password together through `POST /verify-email`. An unsolicited signup can be claimed through `POST /resend-verification` without using the original caller's password. |
| Rider and business onboarding | `POST /register/rider` and `POST /register/business` require an active administrator with `accounts:provision`. Invitations contain no staff-chosen password. The recipient supplies a new password and token to `POST /verify-email`. A business invitation sets its designated account and creates the initial company profile. Company verification remains a separate lifecycle. |
| Administrator provisioning | A trusted operator runs the local provisioning command below. The administrator completes the same email invitation flow. |
| Login and session | `POST /login` returns a signed JWT access token and an opaque refresh token under `data`. Access normally expires in 15 minutes. Refresh expires 14 days after login. Refresh rotates both tokens. `POST /logout` revokes that session. `GET /me` requires a current access token and checks account status and current roles. |
| Verification and recovery | The resend and forgot-password endpoints respond with the same empty 202 for any valid email input. Verification challenges expire after 24 hours and reset challenges after 30 minutes. Successful redemption consumes the outstanding challenges for that purpose. Password reset revokes existing sessions. |

Apply migrations before starting the server. The authentication migration creates the session and challenge records and installs the initial role codes and provisioning permission. Passwords are stored as salted scrypt hashes. The database stores SHA-256 digests of random tokens. Authentication endpoints reject inactive, suspended, and unverified accounts. Tests and logs avoid publishing credentials and tokens.

The enrollment migration marks eligible unverified accounts as requiring password setup. Email verification requires a new password and revokes any older sessions for the account. Users with an older verification link can request a replacement through `POST /resend-verification`.

### Email configuration and administrator bootstrap

Set `AUTH_ACCESS_TOKEN_SECRET` to 32 random bytes encoded as 64 hexadecimal characters in production. Supply the same environment-specific secret to each API instance. A local process without a configured value generates a temporary key, so its access tokens become invalid on restart. A still-valid refresh token can obtain a newly signed access token.

Set `AUTH_FRONTEND_URL`, `SMTP_HOST`, `SMTP_PORT`, and `SMTP_FROM` using the settings in `.env.example`. Set `SMTP_USER` and `SMTP_PASSWORD` together when the relay requires them. Use `SMTP_SECURE=true` for implicit TLS. Production requires HTTPS for the frontend and TLS on the mail transport. The frontend needs `/verify-email` and `/reset-password` pages that read the token from the URL fragment, clear the fragment, and POST the token to the corresponding API. New enrollment links carry `mode=set-password` so the verification screen requests a password.

Use the provisioning command only from a trusted operator shell with an authorised database connection and configured SMTP relay.

```powershell
$env:ADMIN_NAME = 'EpaDash Administrator'
$env:ADMIN_EMAIL = 'admin@example.test'
npm.cmd run auth:provision-admin
```

The command queues an email and logs the account ID. A queued message is not a delivery receipt. If the mail fails or the process stops before dispatch, use `POST /resend-verification`. For development without SMTP, use the injected sender in the integration tests. The authentication rate limiter is per process. Configure shared enforcement and trusted proxy handling before scaling the API behind multiple instances.

### Frontend integration checklist

Use a local SMTP sink and test accounts. The paths below are relative to `/api/v1/auth`.

1. Submit `name` and `email` to `POST /register`. Expect `201` with `customer` in `data.roles`, then show the email confirmation prompt. Login should return `401` until verification succeeds.
2. Open the enrollment link. Read and clear the URL fragment, collect the password for `mode=set-password`, and send `verificationToken` and `password` to `POST /verify-email`. Expect `204`. A second submission of the same token should return `400`.
3. Log in with the verified account and use `data.accessToken` as the bearer credential for `GET /me`. Use `POST /refresh` with the current refresh token, then replace both tokens with the new pair. On logout, send the current refresh token to `POST /logout` and clear the client session. A subsequent `GET /me` with the revoked access token should return `401`.
4. Verify that `POST /forgot-password` and `POST /resend-verification` return `202` with an empty body for valid email input. For password reset, send `resetToken` and the replacement `password` to `POST /reset-password`. Expect `204` and sign in again with the new password.
5. For staff onboarding, invite a rider and a business client with an administrator that holds `accounts:provision`. Confirm that the same email verification screen accepts the invitation and that an ordinary customer receives `403` when attempting to invite an account.

### Verification against disposable PostgreSQL

Use the same Docker Compose project and port configured during local setup. The test server captures emails in memory and performs real PostgreSQL operations. Create a distinct database for each run.

```powershell
$testDb = 'epadash_auth_test_' + ([guid]::NewGuid().ToString('N')).Substring(0, 8)
docker compose exec -T db createdb -U epadash $testDb
if ($LASTEXITCODE -ne 0) { throw 'Could not create the disposable database' }
$previousUrl = $env:DATABASE_URL
try {
    $env:DATABASE_URL = "postgresql://epadash:epadash_local_only@127.0.0.1:5433/$($testDb)?schema=public"
    $env:AUTH_TEST_DATABASE_URL = $env:DATABASE_URL
    npm.cmd run db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'Migrations failed' }
    npm.cmd run test:auth
    if ($LASTEXITCODE -ne 0) { throw 'Auth tests failed' }
} finally {
    $env:DATABASE_URL = $previousUrl
    Remove-Item Env:AUTH_TEST_DATABASE_URL -ErrorAction SilentlyContinue
}
```

### Acceptance traceability

Test references below refer to named cases in [tests/auth.test.ts](tests/auth.test.ts).

| ID | Requirement and implementation | Verification | Status | Outstanding |
| --- | --- | --- | --- | --- |
| AUTH-01 | Customer registration in `routes.ts` and `service.ts` | Customer registration, duplicate email, and unsolicited registration cases | Verified | Frontend verification screen needs the password step. |
| AUTH-02 | Authorised rider enrollment in `routes.ts` and `service.ts` | Rider and business invitation case checks authorisation, profile creation and login | Verified | Rider verification workflow follows in TSK-2026-0164. |
| AUTH-03 | Authorised business enrollment and designated account in `service.ts` | Rider and business invitation case checks company profile creation and status | Verified | Full company verification follows in TSK-2026-0169. |
| AUTH-04 | Login for all four roles in `service.ts` | Customer registration, invitation, invalid credentials and status cases | Verified | — |
| AUTH-05 | Logout and session invalidation in `service.ts` | Rotation, revoked-session replay and concurrent logout/refresh cases | Verified | — |
| AUTH-06 | Salted scrypt hashing and verification in `credentials.ts` | Stored hash check, successful login, wrong password and legacy password rejection | Verified | — |
| AUTH-07 | Signed access tokens in `access-tokens.ts` and token issuance, digest storage and rotation in `service.ts` | Signed claims, key verification, rotation, digest, expiry, concurrent logout and revoked-session cases | Verified | Production requires a shared signing key for API replicas. |
| AUTH-08 | Enumeration-resistant password recovery request in `routes.ts` and `service.ts` | Known and unknown addresses return the same response in the recovery case | Verified | — |
| AUTH-09 | Single-use password reset with session revocation in `service.ts` | Concurrent reset, purpose mismatch, old password and old session checks | Verified | — |
| AUTH-10 | Email verification and SMTP integration in `service.ts` and `email.ts` | Verification, resend and expiry cases plus local SMTP link check | Verified | Live provider delivery is pending relay credentials. |
| AUTH-11 | Bearer authentication middleware in `routes.ts` | Protected profile, unauthorised provisioning and account-status tests | Verified | — |
| AUTH-12 | Validation, error mapping and per-process rate limits in `routes.ts` | Invalid signup data, bad credentials, unusable opaque tokens and rate-limit cases | Verified | Shared rate limits are needed for a multi-instance deployment. |
| AUTH-13 | Account status enforcement in `service.ts` | Unverified, inactive and suspended account cases at login, refresh and protected requests | Verified | — |

The final local run passed 15 authentication tests on fresh PostgreSQL 16 and eight foundation tests. All three migrations applied and Prisma reported the database was up to date. An upgrade fixture verified that the enrollment migration marks existing unverified active and pending accounts for password setup. Both OpenAPI contracts passed validation. An earlier local SMTP sink run captured account setup and password reset links.
