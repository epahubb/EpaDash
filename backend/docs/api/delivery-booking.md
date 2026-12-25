# Delivery booking, address and parcel management

TSK-2026-0170 extends the verified backend in PR #57. Architecture v1.4 §§4–5 define booking authority, the quote-to-booking transaction and initial payment gates. Sections 7 and 10 govern idempotency, sensitive data and access checks. Annex A provides the relational baseline and Annex B specifies the quote and booking interfaces.

The project owner approved configurable parcel limits, the initial parcel categories, separate sender and recipient contact details, versioned GHS pricing with a development routing adapter, and eligibility rules for contact corrections. This implementation extends the Annex B request and detail schemas to capture the contact and parcel attributes required by the task. The [OpenAPI contract](bookings.openapi.json) documents the implemented interface.

## Workflow and access

1. A signed-in customer or the designated account of an active business enters the pickup and drop-off locations and the parcel details. The quote service checks the current owner, validates the parcel against the effective pricing rule and requests the road distance.
2. The service returns a quote ID, a GHS price in integer pesewas, and a 15-minute expiry. The quoted addresses, parcel, distance, owner, actor and pricing-rule version are persisted.
3. The caller submits the quote ID, payment method, sender, recipient, optional delivery instructions and an idempotency key. The backend rechecks ownership and quote validity. It commits the booking, its unique delivery reference, address snapshots, parcel, delivery contacts, price, payment state, initial status history and durable notification work in one transaction.
4. Personal bookings belong to the customer profile. Business bookings belong to the specified business, independently of the account that placed them. Business access is based on the current designation and active business state.
5. A caller can retrieve the permitted booking list or a detailed booking. Dispatch staff holding the separate `dispatch:manage` permission can inspect a dispatchable booking that is awaiting assignment.
6. Before assignment, the current owner can correct the sender, recipient or instructions while the delivery awaits payment or assignment. The confirmed address and parcel snapshots, price and accepted quote are preserved. Changing the route or parcel requires a new quote and booking. TSK-2026-0175 will extend the booking with subsequent shipment transitions and cancellation rules.

The sender and recipient require names and E.164 phone numbers. Instructions can be omitted at creation or cleared with null on an eligible update. Parcel categories are `documents`, `general` and `fragile`. Category defaults to `general`. Weight, when provided, is a positive integer in grams. Dimensions, when provided, contain positive integer length, width and height in centimetres. Both coordinates must be supplied together and within their geographical ranges.

Cash bookings start with shipment status `awaiting_assignment` and payment collection pending. Online bookings start with `awaiting_payment` and collection pending. Verified payment must precede online dispatch. Payment-provider and rider-assignment operations belong to their respective subsequent tasks.

## Pricing configuration

The quote service uses an effective, non-retired `courier-standard` rule version with currency GHS. The rule defines `baseFareMinor`, `perKmMinor`, `minimumFareMinor`, `maxWeightGrams`, `maxDimensionCm` and `serviceLocalities`. A quote is withheld when no applicable validated rate or trusted distance is available.

```text
distance component = ceil(distanceMetres × perKmMinor / 1000)
amountMinor = max(minimumFareMinor, baseFareMinor + distance component)
```

Rates are recorded in integer pesewas. Operations must approve the actual tariffs, localities and limits before live rollout. The following is an example **for a disposable development database only**, using synthetic values solely to exercise the quote calculation.

```sql
INSERT INTO pricing_rule_version
  (rule_code, version, currency, effective_from, configuration)
VALUES (
  'courier-standard', 1, 'GHS', CURRENT_TIMESTAMP,
  '{"baseFareMinor":1000,"perKmMinor":200,"minimumFareMinor":1200,
    "maxWeightGrams":10000,"maxDimensionCm":100,
    "serviceLocalities":["Accra"]}'::jsonb
);
```

Use a fresh fixture database without another overlapping effective rule. Rate versions and their configuration remain immutable historical pricing records. Retire an old version and create a new version through the trusted operational procedure when rates change.

For local development only, `BOOKING_TEST_DISTANCE_METRES` allows testing with a fixed synthetic road distance. Example:

```powershell
$env:BOOKING_TEST_DISTANCE_METRES = '1500'
```

Use approved pricing and a real routing integration before enabling live quotes. The development distance must be absent from production. A missing route or pricing rule results in HTTP 503 and `QUOTE_UNAVAILABLE`.

## API and permissions

All paths are relative to `/api/v1`. JSON success responses use `{ data: ... }`, while errors use the established error envelope with a code, message and request ID.

| Method | Path | Authorisation and behaviour |
| --- | --- | --- |
| POST | `/quotes` | Active customer or current designated business account. Creates a priced quote. |
| POST | `/bookings` | Quote's current eligible owner and original actor. Creates one booking and requires `Idempotency-Key`. |
| GET | `/bookings` | Current personal and active designated business scopes. Returns a paginated collection in newest-first order. |
| GET | `/bookings/{deliveryReference}` | Current personal or active designated business scope, or authorised dispatch staff for a dispatchable booking. |
| PATCH | `/bookings/{deliveryReference}` | Current owner, eligible status and no prior assignment. Accepts only sender, recipient and instructions and requires `Idempotency-Key`. |

An identical booking creation or eligible update replay returns the recorded original response. The service establishes current access before returning a replay. A reused key with changed request content or a conflicting quote claim returns 409.

Idempotency records include a 24-hour expiry timestamp. The current implementation retains records until a controlled cleanup runs. Before live rollout, the data owner must approve retention and cleanup of replay bodies, including the pickup and recipient information in update responses. Cleanup must preserve the agreed retry window and operational audit history.

Historical database rows may lack the newly required parcel, contact or payment records. Incomplete bookings return `BOOKING_INCOMPLETE` for a detailed read and are excluded from the list. These records require controlled reconciliation before client rollout.

Grant the internal `dispatch_staff` role using the established authorised staff grant command. The role carries `dispatch:manage`. Staff permission alone does not grant a right to mutate the booking contacts or access non-dispatchable details.

## Database design

```mermaid
erDiagram
  PRICING_RULE_VERSION ||--o{ DELIVERY_QUOTE : prices
  ACCOUNT ||--o{ DELIVERY_QUOTE : requests
  DELIVERY_QUOTE ||--o| DELIVERY_REQUEST : consumed_by
  CUSTOMER o|--o{ DELIVERY_REQUEST : owns
  BUSINESS_CLIENT o|--o{ DELIVERY_REQUEST : owns
  DELIVERY_REQUEST ||--o{ DELIVERY_ADDRESS : snapshots
  DELIVERY_REQUEST ||--o| PARCEL : includes
  DELIVERY_REQUEST ||--o{ DELIVERY_CONTACT : contacts
  DELIVERY_REQUEST ||--o| DELIVERY_PAYMENT : settlement
  DELIVERY_REQUEST ||--o{ DELIVERY_STATUS_EVENT : history
  RIDER_ASSIGNMENT o|--o{ DELIVERY_STATUS_EVENT : source
  DELIVERY_STATUS_EVENT ||--o{ NOTIFICATION_EVENT : queues
  ACCOUNT ||--o{ DELIVERY_STATUS_EVENT : actor
  ACCOUNT ||--o{ IDEMPOTENCY_RECORD : owns
  DELIVERY_REQUEST {
    uuid id PK
    string reference UK
    uuid quote_id FK,UK
    string current_status_code
    string instructions
  }
  PARCEL {
    uuid delivery_id PK,FK
    string category
    string description
    int weight_grams
    int length_cm
    int width_cm
    int height_cm
  }
  DELIVERY_CONTACT {
    uuid delivery_id PK,FK
    string purpose PK
    string name
    string phone
  }
  DELIVERY_PAYMENT {
    uuid delivery_id PK,FK
    string method
    bigint amount_minor
    string currency
    string collection_state
  }
  DELIVERY_STATUS_EVENT {
    uuid id PK
    uuid delivery_id FK
    int sequence_no
    string status_code
    uuid actor_account_id FK
    uuid assignment_id FK
    datetime occurred_at
    datetime recorded_at
  }
  NOTIFICATION_EVENT {
    uuid id PK
    uuid status_event_id FK
    string event_code
    datetime created_at
    datetime processed_at
  }
  IDEMPOTENCY_RECORD {
    uuid account_id PK,FK
    string operation PK
    string request_key PK
    string request_hash
    int response_status
    json response_body
    string resource_reference
  }
```

The existing unique reference, quote-owner and immutable pricing constraints remain in force. Separate records bind address purpose, contact purpose, parcel details, payment and status history to the booking. The status event produces a unique pending `booking.created` notification event. Notification delivery workers follow in later integration work. An initial booking is created with all required linked records in one transaction, while historical relationships permit additive migration without fabricating missing data.

## Local verification

Follow the [backend setup instructions](../../README.md). Start and migrate a disposable PostgreSQL database, generate Prisma and use the existing integration-test environment variables while the database is active. Run:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
```

For a manual smoke test, sign in with a verified customer account, issue a quote using permitted addresses and parcel details, and submit a cash booking with a new idempotency key. Repeat the same request and verify that the original response is replayed. Retrieve the booking and verify contacts, quote price and address snapshots. Change only the permitted contact fields before assignment. Attempt a cross-account read and an immutable parcel correction to confirm rejection. Repeat using an active business designation.

## Acceptance traceability

All 16 deliverables and 10 acceptance criteria are **Verified**. All 51 tests passed on fresh PostgreSQL 16 and an upgrade from PR #57. Both database paths passed migration replay, Prisma schema comparison, the existing SQL integrity suite and internal grant checks. The upgrade preserved a legacy booking's reference and quoted price without inventing missing payment details. Typecheck, build and OpenAPI validation passed. Booking tests additionally cover microsecond-safe pagination, initial notification work and replay, business designation transfer, permission revocation, previous rider assignment, inconsistent quote pricing, and production rejection of the synthetic routing adapter.

Implementation and test evidence are in the [business-domain routes](../../src/modules/bookings/routes.ts), [booking service](../../src/modules/bookings/service.ts), [validation](../../src/modules/bookings/validation.ts), [database migration](../../prisma/migrations/20261221000000_delivery_booking/migration.sql), [integration tests](../../tests/bookings.test.ts) and [OpenAPI specification](bookings.openapi.json). Approved live tariffs, route-provider configuration and notification workers remain rollout work. Incomplete historical bookings require reconciliation to make their information available through the complete-booking APIs.

| ID | Requirement | Implementation and verification |
| --- | --- | --- |
| D01 / AC01 | Delivery booking creation | Quote-backed POST endpoint. Test creation, current owner, quote expiry and replay. |
| D02 | Individual delivery retrieval | Scoped detail endpoint. Test addresses, parcel, contacts and price. |
| D03 / AC06 | Customer history | Scoped paginated listing. Test separate customer and active business scopes. |
| D04 | Eligible booking update | Contact and instruction update before assignment. Test allowed and rejected changes. |
| D05 / AC03 | Pickup address | Validate and persist pickup snapshot. Test coordinates and detail association. |
| D06 / AC03 | Destination address | Validate and persist drop-off snapshot. Test distinct address purpose and association. |
| D07 / AC04 | Sender information | Sender contact record. Test association and allowed correction. |
| D08 / AC04 | Recipient information | Recipient contact record. Test association and allowed correction. |
| D09 / AC05 | Parcel category | Documents, general and fragile category validation. Test category and default. |
| D10 / AC05 | Parcel description | Quote and persist description. Test association and immutable quote terms. |
| D11 / AC05 | Parcel weight and dimensions | Validate configurable positive limits and complete dimensions. |
| D12 / AC07 | Initial status | Cash and online initial status, pending payment and first status event. |
| D13 / AC02 | Unique delivery reference | Database uniqueness and one-quote consumption. Test duplicate booking attempts. |
| D14 / AC08 | Input validation and errors | Strict request shapes, owner/quote/state checks and standard errors. |
| D15 / AC09 | API documentation and response structure | Versioned OpenAPI contract and this guide. Validate JSON response shapes. |
| D16 / AC10 | Automated endpoint tests | Run PostgreSQL integration suite, existing regressions and fresh/upgrade migration checks. |
