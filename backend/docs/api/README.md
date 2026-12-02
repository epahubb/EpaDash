# EpaDash frontend integration contract

Task **TSK-2026-0152** · Review draft

[OpenAPI contract](openapi.json) defines the courier API under `/api/v1`. Use it to review endpoint paths, parameters, permissions, payloads and errors. The interface names and examples are proposed for frontend review.

## Confirmed launch workflow

1. A customer books for themselves or a designated account books on behalf of its business. The API verifies that association whenever a business identifier is supplied. `POST /quotes` binds the owner, parcel and addresses to the quoted price. `POST /bookings` accepts the `quoteId` and `paymentMethod` and records the quoted details. If the quote is unavailable, `409 QUOTE_UNAVAILABLE` prompts the client to request another.
2. For `online`, the booking owner opens the hosted checkout returned by `POST /bookings/{deliveryReference}/online-payment-attempts`. After the redirect, the client reads `GET /bookings/{deliveryReference}/payment`. Dispatch becomes available after the backend verifies the provider event, reference, amount and currency. A redirect alone leaves dispatch eligibility unchanged.
3. For `cash`, the booking can enter the dispatch queue while payment collection is pending. The dispatcher selects an eligible rider and assigns or reassigns them. When no eligible rider is available, keep the booking unassigned in the queue. The booking and payment details have separate states.
4. The assigned rider submits shipment events. Clients poll authorised tracking snapshots. After delivery, cash is collected and the proposed cash-collection operation records it against the agreed amount. Until recorded, the payment summary remains `pending` even though the delivery is complete. Use the same idempotency key and payload for a retry. A successful retry returns the original result.

### Frontend migration notes

| Existing integration | Courier contract review |
| --- | --- |
| Bearer access token and automatic refresh on `401` | Retain `POST /auth/refresh` with `refreshToken` in the body and tokens under `response.data.data` in Axios. Replace both tokens after refresh. Exclude public auth failures from refresh retries. |
| Axios error normaliser reads `code` and `message` | Preserve those fields and map `details` and `requestId` for validation and support. Handle `403` and `404` without refreshing credentials. Use the `409` error code to determine recovery. |
| Marketplace `/orders` and `/merchants` calls | Point courier screens to `/quotes`, `/bookings` and `/businesses/{businessId}` as appropriate. Business authority is checked on the server. |
| Rider availability toggle and available delivery acceptance | Send explicit availability through `PUT /riders/me/availability`. Read bookings assigned by staff through `/riders/me/bookings`. |
| Rider location | Send samples under the current booking while the web app is active. Use the last sample timestamp to show freshness. An omitted location may be unavailable or outside the viewer’s permissions. |

Reuse an `Idempotency-Key` after a timeout on the operations that require it. A new intended action uses a new key. For paginated lists, follow `data.page.nextCursor` when present. Monetary amounts use integer minor units and a three-letter currency code. Timestamps use ISO 8601 with an offset. The example amounts and expiry timestamps are illustrative.

## Review in Swagger UI

From the repository root in PowerShell, run:

```powershell
$apiDocs = (Resolve-Path backend/docs/api).Path
docker run --rm -p 127.0.0.1:8088:8080 --mount "type=bind,source=$apiDocs,target=/spec,readonly" -e SWAGGER_JSON=/spec/openapi.json -e SUPPORTED_SUBMIT_METHODS='[]' swaggerapi/swagger-ui
```

Open `http://localhost:8088`. Expand Pricing, Bookings, Assignments and Payments to compare the online and cash flows. This preview displays schemas and examples. HTTP calls require an implemented server. [Swagger UI installation](https://swagger.io/docs/open-source-tools/swagger-ui/usage/installation/)

Validate the specification from the repository root with `npx --yes @redocly/cli lint --extends minimal backend/docs/api/openapi.json`.

## Acceptance traceability

| Requirement | Contract evidence | Review check |
| --- | --- | --- |
| Authentication and registration | Authentication operations | Registration, login, token rotation, revocation and recovery. |
| Customer account | Customers operations | Own-profile access and field validation. |
| Rider account and availability | Riders operations | Own profile, explicit availability and scoped assigned list. |
| Business client | Business clients and booking descriptions | Designated account can act within the correct business. |
| Delivery booking | Bookings operations | Accepted quote, delivery reference, snapshots and repeat submission. |
| Delivery pricing | Pricing operations | Quote inputs, amount, expiry and unavailable quote recovery. |
| Rider assignment | Assignments operations | Staff permission, payment gate, eligible rider and stale reassignment. |
| Shipment tracking | Tracking operations | History, scoped polling, foreground location and proof reference. |
| Payments | Payments operations | Verified online collection, pending cash through delivery and post-delivery collection. |
| Notifications | Notifications operations | Recipient-only list and repeatable read receipt. |
| Administrator | Administration and dispatch operations | Staff-specific read, verification and dispatch permissions. |
| Methods, parameters, requests and responses | All operations and reusable schemas | Check request and response examples and declared path parameters. |
| Authentication and authorisation | Security requirements and operation descriptions | Check public, bearer and provider authentication separately and verify resource scope. |
| Status codes and error format | Response definitions and shared Error schema | Check malformed input, expired auth, out-of-scope resources and conflicts. |
| Swagger and submission | Swagger UI preview and this guide | Walk through both payment flows with the frontend developer, then submit for review. |

## Remaining product details

Confirm the shipment transition vocabulary, proof and cancellation rules, tariffs and quote validity, rider eligibility, tracking visibility and retention, and the online provider’s callback details. Confirm which actor may record cash collection and how cash discrepancies or failed collection are reconciled. This draft proposes that the rider who completed the delivery records collection, with a scoped staff reconciliation path. Notification channels, account provisioning beyond individual registration, and refund policy also need product confirmation before their dependent interfaces are finalised.
