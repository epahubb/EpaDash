# Business client registration and verification

TSK-2026-0169 extends the approved authentication and RBAC work in PRs #55 and #56. Architecture v1.4 §3.1 establishes staff review, verified representative contact, transactional business creation and designation, and access through the current designation. Section 4 governs resource ownership, §10 governs audit and access testing, and Annex B defines the existing designated-account profile endpoints. The [business API contract](businesses.openapi.json) records the new operations.

## Approved decisions and workflow

The project owner approved staff invitation for initial representatives, direct applications for additional companies and reapplications, a jurisdiction and registration number for company identity, a business registration certificate as required evidence, and staff-controlled company lifecycle operations. The initial certificate format is a PDF up to 1 MiB. The representative account's verified email and the company's contact email are distinct.

1. A staff member invites a first-time representative through the existing authentication invitation workflow.
2. The verified representative signs in and submits an application with an idempotency key, company details and a registration certificate. The application has its own identifier and remains pending review. The representative can see their application's status.
3. Authorised verification staff inspect the application and download its certificate through the private review endpoint. The uploaded document is reviewed by staff for validity and correspondence with the registration information.
4. Approval creates an active company, establishes its designated account, grants the business role, and records the decision in one transaction. Rejection records the decision and reason. An identical decision retry returns the recorded result, and conflicting decisions receive a conflict response.
5. A rejected registration may be resubmitted as a new application. A representative can operate several individually approved companies. A different representative applying for an existing company must go through a controlled designation change.
6. An authorised staff member can deactivate or reactivate that company with a recorded reason. The business status restricts company-level access while preserving the representative's other business associations and historical bookings, quotes and audit records.

The approved company identifier combines the normalised registration jurisdiction and registration number. The registration jurisdiction uses two uppercase letters. The registration number is uppercase without whitespace and allows letters, digits, a period, slash and hyphen. A same-account identical retry with the same idempotency key returns the original application. A conflicting request or another registration for an existing pending or approved company returns 409. Applications retain their own identities and decision histories.

## Endpoint and access matrix

Paths below are relative to `/api/v1`. Every JSON operation uses the existing `{ data: ... }` success envelope or the standard error envelope.

| Operation | Required access | Purpose |
| --- | --- | --- |
| `POST /business-applications` | Active verified representative with eligible invitation or business association | Submit company details and certificate. Returns the original 201 pending response for an identical replay, including after a decision. Use the application GET operation for current status. |
| `GET /business-applications` | Authenticated applicant | List own applications with cursor pagination. |
| `GET /business-applications/{applicationId}` | Current owner of application | Read application and verification status. |
| `GET /admin/business-applications` | Administrator with `businesses:verify` | List applications for review with cursor pagination. |
| `GET /admin/business-applications/{applicationId}/certificate` | Administrator with `businesses:verify` | Download the private PDF certificate as an attachment. |
| `PUT /admin/business-applications/{applicationId}/verification` | Administrator with `businesses:verify` | Approve or reject with a reason. Approval creates the company and designation atomically. |
| `GET/PATCH /businesses/{businessId}` | Current designated account with business role and active business | Existing name and contact email profile contract from PR #56. |
| `GET /businesses/{businessId}/registration` | Current designated account with business role and active business | Read registration and contact information. |
| `PATCH /businesses/{businessId}/registration` | Current designated account with business role and active business | Update contact person, E.164 phone or business address. |
| `PUT /admin/businesses/{businessId}/status` | Administrator with `businesses:status` | Activate or deactivate a business with an audit reason. |

For registration, send the required company name, registration jurisdiction and number, contact person, company contact email, E.164 phone number, business address and the certificate as standard base64 in `certificateBase64`. Supply a new `Idempotency-Key` header for a new request and retain that key for retries. The decoded certificate limit is 1,048,576 bytes. PDF header and end marker checks establish basic file format. Verification staff are responsible for assessing the document's authenticity.

Application access is scoped to the authenticated applicant. Staff permissions are separate, allowing a verifier to inspect evidence without company lifecycle authority. Missing or out-of-scope records receive the relevant 404 response. On each protected request, the current role, grant, designation and company status determine access.

The certificate is stored privately as database bytes with a SHA-256 digest. Ordinary application and company responses expose the digest and relevant metadata only. Authorised reviewers retrieve the PDF through a private attachment response with `X-Content-Type-Options: nosniff`. Sensitive audit events record actors, targets, decisions, reasons and request IDs without certificate contents. Production policies for retention, backup protection and evidence review remain operational configuration.

## Database compatibility and architecture decisions

The extension keeps the approved profile endpoints and legacy records from TSK-2026-0164. Existing historical company registrations can have null values for the new registration fields. Before rollout with existing clients, an authorised operator must reconcile their registration identities against the registry and backfill confirmed pairs without guessing from names. Until then, duplicate detection applies to known registration identities. Existing legacy verification decisions remain available. Retire the earlier approval workers before enabling this workflow so only certificate-backed applications can receive new approvals. Dedicated identifiers allow repeat applications and multiple companies under the same account. The immutable application's company name is the reviewed legal name. The designated business profile name remains editable as specified by Annex B.

Certificate bytes and application metadata reside in PostgreSQL so submission and evidence persistence can be atomic using the existing Prisma transaction infrastructure. This uses the same local PostgreSQL development environment and avoids a public file path.

```mermaid
erDiagram
  ACCOUNT ||--o{ BUSINESS_APPLICATION : submits
  ADMINISTRATOR o|--o{ BUSINESS_APPLICATION : reviews
  BUSINESS_CLIENT o|--o| BUSINESS_APPLICATION : created_by_approval
  ACCOUNT ||--o{ BUSINESS_CLIENT : designated_for
  ACCOUNT ||--o{ ACCOUNT_AUDIT_EVENT : actor
  BUSINESS_APPLICATION {
    uuid id PK
    uuid account_id FK
    string registration_jurisdiction
    string registration_number
    bytes certificate
    string certificate_sha256
    string status_code
    uuid reviewer_id FK
    uuid business_id FK,UK
    string idempotency_key
    datetime decided_at
  }
  BUSINESS_CLIENT {
    uuid id PK
    uuid designated_account_id FK
    string registration_jurisdiction
    string registration_number
    string status_code
  }
```

The database enforces one pending application per canonical registration identity, one registered company per identity, and an immutable decided application. Mutations retry a known rolled-back transaction at most twice with backoff. A retry after an unknown outcome relies on the idempotency key and original submission response.

## Setup, testing and integration

Start the disposable PostgreSQL database and apply the migrations using the [backend setup instructions](../../README.md). Set the required disposable database test URL using the authentication integration test procedure, then perform the checks before the script restores environment variables.

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
```

For manual integration, invite and email-verify a representative, submit a certificate-backed application, and repeat the same request with the same idempotency key. Verify the original 201 response is returned. Use a reviewer holding only `businesses:verify` to inspect the certificate and approve the application. Obtain the business ID from `GET /business-applications/{applicationId}` and open `GET /businesses/{businessId}` as the representative. Confirm another representative receives 404. Test deactivation and reactivation with a staff member holding `businesses:status`.

Final verification passed 44 tests on both a fresh PostgreSQL 16 database and an upgrade from PR #56. Tests include invitation and email verification using a captured test message, separate company and representative emails, private certificate retrieval, duplicate and concurrent registration, original submission replay before and after verification decisions, staff grant revocation, changed designation, immutable review evidence, bounded transaction retries, validation and status isolation. Live SMTP delivery remains an integration check. Migration replay, schema comparison and the existing SQL integrity suite passed on both database paths. The upgrade also preserved a legacy approved company and its review decision with unknown registration details. Typecheck, build, internal staff grant checks and OpenAPI specification validation passed.

## Requirements traceability

The 13 deliverables and eight acceptance criteria below are **Verified** against the [business routes](../../src/modules/businesses/routes.ts), [business service](../../src/modules/businesses/service.ts), [migration](../../prisma/migrations/20261220000000_business_onboarding/migration.sql), [business endpoint tests](../../tests/businesses.test.ts), [account regression tests](../../tests/accounts.test.ts), and [OpenAPI specification](businesses.openapi.json). The legacy registry reconciliation and operator setup described above remain deployment tasks.

| ID | Requirement | Implementation and associated verification |
| --- | --- | --- |
| D01 / AC01 | Business client registration | Submit a certificate-backed application. Test authenticated eligible representative registration and creation. |
| D02 | Business profile creation | Staff approval transaction. Test creation, designated account and role assignment, plus retry consistency. |
| D03 / AC03 | Business profile retrieval | Existing profile read and registration details. Test an active designation and historical nullable fields. |
| D04 / AC03 | Business profile update | Existing profile patch and registration contact update. Test supported fields and invalid updates. |
| D05 | Business contact information | Company contact email, contact person, E.164 phone and address. Test read/update and representative email separation. |
| D06 | Registration information capture | Jurisdiction, normalised registration number and PDF registration certificate. Test persistence and private certificate retrieval. |
| D07 / AC04 | Business verification status | Applicant status and scoped staff review. Test pending, approval, rejection, reapplication and decision history. |
| D08 | Business activation | Dedicated business status operation. Test staff-authorised reactivation and current access. |
| D09 | Business deactivation | The same scoped status operation. Test immediate business-level access restriction and other company access. |
| D10 / AC06 | Input validation and errors | Strict request validation and standard errors. Test invalid fields, invalid evidence and oversized requests. |
| D11 / AC05 | Role-based access | Authenticated ownership plus separately assigned verification and lifecycle permissions. Test cross-account denial and staff grant checks. |
| D12 / AC07 | API documentation and response structure | OpenAPI specification and this guide. Validate contract and JSON responses. |
| D13 / AC08 | Automated endpoint tests | PostgreSQL integration tests for major workflows and regression tests from prior tasks. Run fresh and upgraded database paths. |
| AC02 | Duplicate registrations | Canonical registration identity and request idempotency. Test same-key retries, different-key conflict, concurrent requests and reapplication after rejection. |
