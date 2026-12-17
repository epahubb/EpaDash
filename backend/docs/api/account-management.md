# Role-based access and account management

TSK-2026-0164 builds on the authenticated session and invitation model from TSK-2026-0163. Architecture v1.4 sections 3, 4 and 10 and Annex B govern access, audit and the existing API shapes. The [OpenAPI contract](accounts.openapi.json) includes the account and verification operations specified for this task.

## Access and workflow

| Operation | Required access | Scope and result |
| --- | --- | --- |
| Read or update customer profile | Customer | Own profile. Update name and E.164 phone. |
| Read rider profile or set availability | Rider | Own profile. Verification and availability are separate. |
| Read or update business profile | Business | Active business with the caller as its current designated account. Update name and contact email. |
| List accounts | Administrator with `accounts:read` | Paginated identity and platform roles. |
| Change account status | Administrator with `accounts:status` | Change another account to active, inactive or suspended. Restriction revokes sessions in the same transaction. Reactivating an unverified account returns it to pending verification. |
| Record rider verification | Administrator with `riders:verify` | Append the reviewer, decision and optional reason. A retry of the current decision from the same reviewer with the same reason returns the existing outcome. |
| Review business invitations | Administrator with `businesses:verify` | List invitations, invitee account email verification and decisions. Approval requires an active invitee who verified their email. The approval transaction creates the business, sets its designated account, grants the business role and records the decision and audit event. A rejection leaves the business and role unassigned. |

Profile reads use the authenticated account or a current designation. Request validation rejects extra writable fields. A missing or out-of-scope business returns 404 to callers who hold the business role. An account with the wrong role receives 403. Platform role codes stay stable and staff grants are resolved from PostgreSQL at request time.

Sensitive writes store request ID, actor, target, action, timestamp and the decision or reason when applicable. Profile audit records carry no changed contact values. PostgreSQL preserves account audit entries and business decisions as append-only records. Staff writes lock the authoriser account before rechecking grants and hold the lock through commit. The internal grant command uses the same lock ordering.

The approved implementation scope adds three operations to the Annex B baseline. `PUT /admin/accounts/{accountId}/status` returns the ID and resulting status. `GET /admin/business-invitations` lists invitations. `PUT /admin/business-invitations/{accountId}/verification` records the result of staff review. `accountEmailVerified` refers to the invitee's mailbox. The company's contact email is separate.

This slice decides the first invitation created by TSK-2026-0163. Identical approval or rejection retries return the recorded outcome. A conflicting decision returns 409. TSK-2026-0169 will need separate application identifiers for reapplication and additional companies under the same account. It also extends evidence intake, registration details and the company lifecycle. Account suspension here concerns the user identity.

The `accounts` module handles the customer, rider, business and staff routes for this scope. A compact ERD for the new records follows.

```mermaid
erDiagram
    ACCOUNT ||--o| AUTH_BUSINESS_INVITATION : receives
    AUTH_BUSINESS_INVITATION ||--o| BUSINESS_VERIFICATION : has
    ADMINISTRATOR ||--o{ BUSINESS_VERIFICATION : reviews
    BUSINESS_CLIENT o|--o| BUSINESS_VERIFICATION : results_from_approval
    ACCOUNT ||--o{ ACCOUNT_AUDIT_EVENT : acts_in
    BUSINESS_VERIFICATION {
      uuid account_id PK,FK
      uuid reviewer_id FK
      uuid business_id FK,UK "Optional for rejection"
      string decision_code
      string reason
      datetime decided_at
    }
    ACCOUNT_AUDIT_EVENT {
      uuid id PK
      uuid actor_id FK
      string target_type
      uuid target_id "Polymorphic audit target"
      string action
      string decision
      string reason
      uuid request_id
      string database_operator "Internal grant changes"
      datetime created_at
    }
```

## Internal staff grants

Use `scripts/set-staff-grant.sql` from the restricted database operator process. The command requires an active, verified authorising administrator with `accounts:grant_staff`, a different target administrator, one scoped role, an operation and a reason. A trusted database operator must explicitly bootstrap the `staff_grant_manager` role under the project's existing access approval process. The script allows only the four operational roles below. Run from `backend/` using the operator's approved PostgreSQL connection settings.

```powershell
$actorId = 'authorising-admin-account-uuid'
$targetId = 'staff-account-uuid'
psql "--set=actor_id=$actorId" "--set=target_id=$targetId" --set=role_code=account_reader --set=operation=grant '--set=reason=Approved staff scope' --file=scripts/set-staff-grant.sql
```

Substitute actual account UUIDs for the placeholders. Allowed role codes are `account_reader`, `account_status_manager`, `rider_verifier`, and `business_verifier`. One transaction applies the change and records both the authorising account and the authenticated PostgreSQL login. Repeating the same change produces no duplicate grant or audit record. Existing sessions reflect committed grants on their next request.

## Verification

Use the disposable PostgreSQL setup in the [backend README](../../README.md). Inside its `try` block, replace `npm.cmd run test:auth` with `npm.cmd test` so that the authentication and account integration suites run against the disposable connection before the environment is restored. Run typecheck and build after Prisma generation.

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
```

Send two different customer sessions to `GET /api/v1/customers/me` and confirm each sees its own account. Sign in as a scoped staff account, exercise its granted operation and confirm an operation requiring a different grant returns 403. Revoke that grant internally, then retry with the same access token. For business verification, try approval before email confirmation, confirm the invitee email, then retry and verify access to the newly designated business.

## Requirements traceability

Implementation evidence is in the [authorization routes](../../src/modules/accounts/routes.ts), [account service](../../src/modules/accounts/service.ts), [database migration](../../prisma/migrations/20261216000000_account_access_and_verification/migration.sql), [internal grant command](../../scripts/set-staff-grant.sql) and [PostgreSQL HTTP suite](../../tests/accounts.test.ts). The HTTP suite includes a concurrent grant revocation check for account status writes and a status-only response check.

Verification status for D01–D12 and AC01–AC07 is **Verified** on disposable PostgreSQL 16. All 36 tests passed on a fresh database and on an upgrade from PR #55. Both databases passed migration replay, schema comparison and the baseline SQL integrity suite. The grant command rejected an unscoped authoriser and recorded exactly one grant and one revoke with the database operator identity. Typecheck, build and OpenAPI validation passed. The staff grant manager still requires explicit bootstrap per deployment. Business evidence intake and subsequent company lifecycle operations are tracked under TSK-2026-0169.

| ID | Requirement | Implementation and verification |
| --- | --- | --- |
| D01 / AC01 | Role definition and appropriate membership | Platform roles and internal staff role assignments. Integration tests exercise customer, rider, business and administrator sessions and verify an approved invitee gains the business role. |
| D02 / AC03 | Permission structure and scoped administrators | Distinct grants, reusable route middleware and live checks on sensitive writes. Tests distinguish scoped staff, unscoped staff, and a revoked grant in an existing session. |
| D03 | Customer read and update | `GET/PATCH /customers/me`. Tests cover permitted fields and caller ownership. |
| D04 | Rider read and update | `GET /riders/me` and `PUT /riders/me/availability`. Tests verify availability and verification are independent. |
| D05 / AC02 | Business profiles and ownership | `GET/PATCH /businesses/{businessId}`. Tests deny another business and an existing session after designation changes. |
| D06 | Administrator account management | Scoped, paginated account listing and status changes. Tests check public fields, cursor paging and denial without the grant. |
| D07 / AC04 | Activation, deactivation and suspension | Status mutation and session revocation in one transaction. Tests verify both restrictions and fresh login after activation. |
| D08 / AC05 | Rider verification | Staff decision endpoint retains history. Tests cover permission, repeats and a later change of decision. |
| D09 / AC05 | Business verification | Queue and decision endpoint. Tests cover approval, invitee account email verification, concurrent retry, rejection and immutable decisions. |
| D10 | Authorization middleware | Reuses the bearer session principal and adds role or staff grant checks. Tests cover 401, 403 and scoped 404. |
| D11 / AC06 | User activity and sensitive-operation audit | Transactional audit records for profile, availability, status, verification and internal staff grants. Tests check recorded actor, reason and request ID. |
| D12 / AC07 | Access validation, tested and documented APIs | Strict body/query validation, OpenAPI and PostgreSQL HTTP tests. |
