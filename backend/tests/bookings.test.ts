import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/database/client.js";
import { createAccountService } from "../src/modules/accounts/service.js";
import { createAuthService } from "../src/modules/auth/service.js";
import { hashPassword } from "../src/modules/auth/credentials.js";
import { createBusinessService } from "../src/modules/businesses/service.js";
import { createBookingService } from "../src/modules/bookings/service.js";
import { createRoutingAdapter } from "../src/modules/bookings/routing.js";

const url = process.env.AUTH_TEST_DATABASE_URL;
const password = "booking-test-passphrase-2026";
const api = "/api/v1";
const quotes = `${api}/quotes`;
const bookings = `${api}/bookings`;
const pickup = { line1: "12 Example Street", locality: "Accra", latitude: 5.56, longitude: -0.2 };
const dropoff = { line1: "20 Sample Avenue", locality: "Accra" };
const parcel = { description: "Documents", category: "documents", weightGrams: 500,
  dimensionsCm: { length: 30, width: 20, height: 5 } };
const sender = { name: "Example Sender", phone: "+233241234567" };
const recipient = { name: "Example Recipient", phone: "+233242234567" };
const price = { amountMinor: 1300, currency: "GHS" };
let database: ReturnType<typeof createDatabase>;
let app: ReturnType<typeof createApp>;
let hash: string;
let routeDistance: number | null;

async function fixture(role: "customer" | "business" | "admin" | "rider", grants: string[] = []) {
  return database.client.account.create({ data: {
    emailNormalized: `${randomUUID()}@example.test`, displayName: "Booking test account", passwordHash: hash,
    statusCode: "active", emailVerifiedAt: new Date(),
    roles: { create: [role, ...grants].map((code) => ({ role: { connect: { code } } })) },
    ...(role === "customer" && { customer: { create: {} } }),
    ...(role === "rider" && { rider: { create: {} } }),
    ...(role === "admin" && { administrator: { create: {} } }),
  }, include: { customer: true, administrator: true, rider: true } });
}

async function signIn(email: string) {
  const result = await request(app).post(`${api}/auth/login`).send({ email, password }).expect(200);
  return `Bearer ${result.body.data.accessToken}`;
}

async function businessFor(accountId: string) {
  return database.client.businessClient.create({ data: {
    designatedAccountId: accountId, name: "Booking test business",
    contactEmail: `${randomUUID()}@example.test`, statusCode: "active",
  } });
}

function quote(token: string, overrides: Record<string, unknown> = {}) {
  return request(app).post(quotes).set("Authorization", token).send({ pickup, dropoff, parcel, ...overrides });
}

function create(token: string, quoteId: string, key: string = randomUUID(), overrides: Record<string, unknown> = {}) {
  return request(app).post(bookings).set("Authorization", token).set("Idempotency-Key", key)
    .send({ quoteId, paymentMethod: "cash", sender, recipient, instructions: "Call when arriving", ...overrides });
}

function amend(token: string, reference: string, payload: Record<string, unknown>, key: string = randomUUID()) {
  return request(app).patch(`${bookings}/${reference}`).set("Authorization", token).set("Idempotency-Key", key).send(payload);
}

it("uses an explicit test routing distance and rejects that configuration in production", async () => {
  await expect(createRoutingAdapter({}, "production")(pickup, dropoff)).resolves.toBeNull();
  await expect(createRoutingAdapter({ BOOKING_TEST_DISTANCE_METRES: "1500" }, "test")(pickup, dropoff)).resolves.toBe(1500);
  expect(() => createRoutingAdapter({ BOOKING_TEST_DISTANCE_METRES: "1500" }, "production")).toThrow();
  expect(() => createRoutingAdapter({ BOOKING_TEST_DISTANCE_METRES: "1.5" }, "development")).toThrow();
});

describe.skipIf(!url)("Delivery booking and parcel management on PostgreSQL", () => {
  beforeAll(async () => {
    if (!url || !/^\/epadash_auth_test_[a-z0-9_]+$/.test(new URL(url).pathname)) {
      throw new Error("Use a migrated disposable epadash_auth_test_* database.");
    }
    database = createDatabase(url, 10, 3000);
    hash = await hashPassword(password);
    await database.client.pricingRuleVersion.create({ data: {
      ruleCode: "courier-standard", version: 1, currency: "GHS", effectiveFrom: new Date(Date.now() - 86400000),
      configuration: { baseFareMinor: 1000, perKmMinor: 200, minimumFareMinor: 1200,
        maxWeightGrams: 10000, maxDimensionCm: 100, serviceLocalities: ["Accra"] },
    } });
  });

  beforeEach(() => {
    routeDistance = 1500;
    const logger = vi.fn();
    const auth = createAuthService(database.client, async () => {}, logger, randomBytes(32));
    app = createApp(database.check, logger, auth, createAccountService(database.client),
      createBusinessService(database.client), createBookingService(database.client, async () => routeDistance));
  });
  afterAll(async () => { await database?.disconnect(); });

  it("creates a priced quote, cash booking and online booking with complete snapshots and atomic initial states", async () => {
    const customer = await fixture("customer");
    const token = await signIn(customer.emailNormalized);
    const issued = await quote(token).expect(201);
    expect(issued.body.data.price).toEqual(price);
    const savedQuote = await database.client.deliveryQuote.findUniqueOrThrow({ where: { id: issued.body.data.quoteId } });
    expect(savedQuote.customerId).toBe(customer.customer!.id);
    expect(Math.abs(savedQuote.expiresAt.getTime() - savedQuote.createdAt.getTime() - 15 * 60 * 1000)).toBeLessThan(1000);
    const cash = await create(token, savedQuote.id).expect(201);
    expect(cash.body.data).toMatchObject({ status: "awaiting_assignment", paymentMethod: "cash", price });
    const reference = cash.body.data.deliveryReference;
    expect(reference).toEqual(expect.any(String));
    const stored = await database.client.deliveryRequest.findUniqueOrThrow({
      where: { reference }, include: { addresses: true, parcel: true, contacts: true, payment: true, statusEvents: true },
    });
    expect(stored.quoteId).toBe(savedQuote.id);
    expect(stored.customerId).toBe(customer.customer!.id);
    expect(stored.addresses).toEqual(expect.arrayContaining([
      expect.objectContaining({ purpose: "pickup", line1: pickup.line1, locality: pickup.locality }),
      expect.objectContaining({ purpose: "dropoff", line1: dropoff.line1, locality: dropoff.locality }),
    ]));
    expect(stored.addresses).toHaveLength(2);
    expect(stored.parcel).toMatchObject({ category: "documents", description: parcel.description,
      weightGrams: 500, lengthCm: 30, widthCm: 20, heightCm: 5 });
    expect(stored.contacts).toEqual(expect.arrayContaining([
      expect.objectContaining({ purpose: "sender", ...sender }), expect.objectContaining({ purpose: "recipient", ...recipient }),
    ]));
    expect(stored.contacts).toHaveLength(2);
    expect(stored.payment).toMatchObject({ method: "cash", amountMinor: 1300n, currency: "GHS", collectionState: "pending" });
    expect(stored.statusEvents).toEqual([expect.objectContaining({ sequenceNo: 1, statusCode: "awaiting_assignment", actorAccountId: customer.id })]);
    expect(await database.client.notificationEvent.findMany({ where: { statusEventId: stored.statusEvents[0].id } }))
      .toEqual([expect.objectContaining({ eventCode: "booking.created", processedAt: null })]);
    const detail = await request(app).get(`${bookings}/${reference}`).set("Authorization", token).expect(200);
    expect(detail.body.data).toMatchObject({ ...cash.body.data, pickup, dropoff, parcel, sender, recipient, instructions: "Call when arriving" });
    const { category: _category, ...defaultParcel } = parcel;
    const onlineQuote = await quote(token, { parcel: defaultParcel }).expect(201);
    const online = await create(token, onlineQuote.body.data.quoteId, randomUUID(), { paymentMethod: "online" }).expect(201);
    expect(online.body.data).toMatchObject({ paymentMethod: "online", status: "awaiting_payment", price });
    expect(online.body.data.deliveryReference).not.toBe(reference);
    const onlineRecord = await database.client.deliveryRequest.findUniqueOrThrow({
      where: { reference: online.body.data.deliveryReference }, include: { payment: true, statusEvents: true, parcel: true },
    });
    expect(onlineRecord.payment).toMatchObject({ method: "online", amountMinor: 1300n, collectionState: "pending" });
    expect(onlineRecord.parcel?.category).toBe("general");
    expect(onlineRecord.statusEvents).toEqual([expect.objectContaining({ statusCode: "awaiting_payment" })]);
    expect(await database.client.notificationEvent.count({ where: { statusEventId: onlineRecord.statusEvents[0].id } })).toBe(1);
  });

  it("validates addresses, parcel limits, contact fields, authentication, routing and required booking intent", async () => {
    const customer = await fixture("customer");
    const token = await signIn(customer.emailNormalized);
    const rider = await fixture("rider");
    const riderToken = await signIn(rider.emailNormalized);
    await request(app).post(quotes).send({ pickup, dropoff, parcel }).expect(401);
    await quote(riderToken).expect(403);
    await request(app).get(bookings).set("Authorization", riderToken).expect(403);
    await quote(token, { pickup: { line1: "Street", locality: "Accra", latitude: 5 } }).expect(400);
    await quote(token, { pickup: { ...pickup, latitude: 91 } }).expect(400);
    await quote(token, { parcel: { ...parcel, category: "unsupported" } }).expect(400);
    await quote(token, { parcel: { ...parcel, category: "fragile" } }).expect(201);
    await quote(token, { parcel: { ...parcel, weightGrams: 10001 } }).expect(400);
    await quote(token, { parcel: { ...parcel, dimensionsCm: { length: 101, width: 10, height: 10 } } }).expect(400);
    await quote(token, { parcel: { ...parcel, description: "invalid\u0000text" } }).expect(400);
    routeDistance = null;
    await quote(token).expect(503);
    routeDistance = 0;
    expect((await quote(token).expect(201)).body.data.price).toEqual({ amountMinor: 1200, currency: "GHS" });
    routeDistance = 1500;
    const issued = await quote(token).expect(201);
    const id = issued.body.data.quoteId;
    await request(app).post(bookings).set("Authorization", token).send({ quoteId: id, paymentMethod: "cash", sender, recipient }).expect(400);
    await create(token, id, randomUUID(), { sender: { name: "Sender", phone: "0241234567" } }).expect(400);
    await create(token, id, randomUUID(), { recipient: undefined }).expect(400);
    await create(token, id, randomUUID(), { amountMinor: 100 }).expect(400);
    expect(await database.client.deliveryRequest.count({ where: { quoteId: id } })).toBe(0);
  });

  it("replays the original creation response and serializes competing quote claims", async () => {
    const customer = await fixture("customer");
    const other = await fixture("customer");
    const token = await signIn(customer.emailNormalized);
    const otherToken = await signIn(other.emailNormalized);
    const issued = await quote(token).expect(201);
    const id = issued.body.data.quoteId;
    const key = randomUUID();
    const results = await Promise.all([create(token, id, key), create(token, id, key)]);
    expect(results.map((result) => result.status)).toEqual([201, 201]);
    expect(results[0].body).toEqual(results[1].body);
    await create(token, id, key, { paymentMethod: "online" }).expect(409);
    await create(token, id).expect(409);
    expect(await database.client.deliveryRequest.count({ where: { quoteId: id } })).toBe(1);
    expect(await database.client.notificationEvent.count({ where: { statusEvent: { delivery: { quoteId: id } } } })).toBe(1);
    const unclaimed = await quote(token).expect(201);
    await create(otherToken, unclaimed.body.data.quoteId).expect(409);
    const claims = await Promise.all([create(token, unclaimed.body.data.quoteId), create(token, unclaimed.body.data.quoteId)]);
    expect(claims.map((result) => result.status).sort()).toEqual([201, 409]);
  });

  it("rejects expired quotes and uses ownership-scoped, stable pagination for history", async () => {
    const owner = await fixture("customer");
    const other = await fixture("customer");
    const token = await signIn(owner.emailNormalized);
    const otherToken = await signIn(other.emailNormalized);
    const issued = await quote(token).expect(201);
    const template = await database.client.deliveryQuote.findUniqueOrThrow({ where: { id: issued.body.data.quoteId } });
    const expired = await database.client.deliveryQuote.create({ data: {
      rateVersionId: template.rateVersionId, requestedByAccountId: owner.id, customerId: owner.customer!.id,
      inputSnapshot: template.inputSnapshot!, amountMinor: template.amountMinor, currency: template.currency,
      createdAt: new Date(Date.now() - 7200000), expiresAt: new Date(Date.now() - 3600000),
    } });
    await create(token, expired.id).expect(409);
    const inconsistent = await database.client.deliveryQuote.create({ data: {
      rateVersionId: template.rateVersionId, requestedByAccountId: owner.id, customerId: owner.customer!.id,
      inputSnapshot: template.inputSnapshot!, amountMinor: template.amountMinor + 1n, currency: template.currency,
      expiresAt: new Date(Date.now() + 900000),
    } });
    await create(token, inconsistent.id).expect(409);
    const first = await create(token, template.id).expect(201);
    const secondQuote = await quote(token).expect(201);
    const second = await create(token, secondQuote.body.data.quoteId).expect(201);
    await database.client.$executeRaw`UPDATE delivery_request SET created_at = '2026-01-01 00:00:00.000900+00'::timestamptz WHERE reference=${first.body.data.deliveryReference}`;
    await database.client.$executeRaw`UPDATE delivery_request SET created_at = '2026-01-01 00:00:00.000800+00'::timestamptz WHERE reference=${second.body.data.deliveryReference}`;
    const historicQuote = await quote(token).expect(201);
    const legacy = await database.client.deliveryRequest.create({ data: { quoteId: historicQuote.body.data.quoteId,
      reference: "LEGACY-" + randomUUID(), placedByAccountId: owner.id, customerId: owner.customer!.id, currentStatusCode: "awaiting_assignment" } });
    await request(app).get(`${bookings}/${legacy.reference}`).set("Authorization", token).expect(409);
    await request(app).get(bookings).query({ cursor: legacy.id }).set("Authorization", token).expect(400);
    const otherQuote = await quote(otherToken).expect(201);
    const otherBooking = await create(otherToken, otherQuote.body.data.quoteId).expect(201);
    await request(app).get(`${bookings}/${otherBooking.body.data.deliveryReference}`).set("Authorization", token).expect(404);
    const pageOne = await request(app).get(bookings).query({ limit: 1 }).set("Authorization", token).expect(200);
    expect(pageOne.body.data.items).toHaveLength(1);
    expect(pageOne.body.data.items[0].deliveryReference).toBe(first.body.data.deliveryReference);
    const cursor = pageOne.body.data.page.nextCursor;
    expect(cursor).toEqual(expect.any(String));
    const pageTwo = await request(app).get(bookings).query({ limit: 1, cursor }).set("Authorization", token).expect(200);
    const references = [...pageOne.body.data.items, ...pageTwo.body.data.items].map((item: { deliveryReference: string }) => item.deliveryReference);
    expect(references.sort()).toEqual([first.body.data.deliveryReference, second.body.data.deliveryReference].sort());
    expect(pageTwo.body.data.page.nextCursor).toBeUndefined();
  });

  it("enforces designated business scope, deactivation and staff dispatch read permissions", async () => {
    const representative = await fixture("business");
    const other = await fixture("business");
    const business = await businessFor(representative.id);
    const otherBusiness = await businessFor(other.id);
    const token = await signIn(representative.emailNormalized);
    const otherToken = await signIn(other.emailNormalized);
    const staff = await fixture("admin", ["dispatch_staff"]);
    const staffToken = await signIn(staff.emailNormalized);
    const unscoped = await fixture("admin");
    const unscopedToken = await signIn(unscoped.emailNormalized);
    await quote(token, { businessId: otherBusiness.id }).expect(403);
    const issued = await quote(token, { businessId: business.id }).expect(201);
    const key = randomUUID();
    const cash = await create(token, issued.body.data.quoteId, key, { businessId: business.id }).expect(201);
    const reference = cash.body.data.deliveryReference;
    expect(cash.body.data.businessId).toBe(business.id);
    await request(app).get(`${bookings}/${reference}`).set("Authorization", otherToken).expect(404);
    await request(app).get(`${bookings}/${reference}`).set("Authorization", staffToken).expect(200);
    await request(app).get(`${bookings}/${reference}`).set("Authorization", unscopedToken).expect(404);
    await request(app).get(bookings).set("Authorization", staffToken).expect(403);
    const editKey = randomUUID();
    await amend(token, reference, { instructions: "New instructions" }, editKey).expect(200);
    const onlineQuote = await quote(token, { businessId: business.id }).expect(201);
    const online = await create(token, onlineQuote.body.data.quoteId, randomUUID(), { businessId: business.id, paymentMethod: "online" }).expect(201);
    await request(app).get(`${bookings}/${online.body.data.deliveryReference}`).set("Authorization", staffToken).expect(404);
    const activeHistory = await request(app).get(bookings).set("Authorization", token).expect(200);
    expect(activeHistory.body.data.items.map((item: { deliveryReference: string }) => item.deliveryReference).sort())
      .toEqual([reference, online.body.data.deliveryReference].sort());
    expect((await request(app).get(bookings).set("Authorization", otherToken).expect(200)).body.data.items).toEqual([]);
    await database.client.businessClient.update({ where: { id: business.id }, data: { statusCode: "inactive" } });
    await request(app).get(`${bookings}/${reference}`).set("Authorization", token).expect(404);
    await amend(token, reference, { instructions: "Forbidden" }).expect(404);
    const history = await request(app).get(bookings).set("Authorization", token).expect(200);
    expect(history.body.data.items).toEqual([]);
    await create(token, issued.body.data.quoteId, key, { businessId: business.id }).expect(403);
    await database.client.businessClient.update({ where: { id: business.id }, data: { statusCode: "active", designatedAccountId: other.id } });
    await create(token, issued.body.data.quoteId, key, { businessId: business.id }).expect(403);
    const replacementBusiness = await businessFor(representative.id);
    const replacementQuote = await quote(token, { businessId: replacementBusiness.id }).expect(201);
    const conflict = await create(token, replacementQuote.body.data.quoteId, key, { businessId: replacementBusiness.id }).expect(409);
    expect(conflict.body.code).toBe("IDEMPOTENCY_CONFLICT");
    await amend(token, reference, { instructions: "New instructions" }, editKey).expect(404);
    await request(app).get(`${bookings}/${reference}`).set("Authorization", otherToken).expect(200);
    const grant = await database.client.role.findUniqueOrThrow({ where: { code: "dispatch_staff" } });
    await database.client.accountRole.delete({ where: { accountId_roleId: { accountId: staff.id, roleId: grant.id } } });
    await request(app).get(`${bookings}/${reference}`).set("Authorization", staffToken).expect(404);
  });

  it("updates contact details and instructions only before assignment and keeps quoted terms and audit history", async () => {
    const owner = await fixture("customer");
    const other = await fixture("customer");
    const token = await signIn(owner.emailNormalized);
    const otherToken = await signIn(other.emailNormalized);
    const issued = await quote(token).expect(201);
    const quoteId = issued.body.data.quoteId;
    const key = randomUUID();
    const created = await create(token, quoteId, key).expect(201);
    const reference = created.body.data.deliveryReference;
    const updatedContact = { name: "Updated Sender", phone: "+233250111111" };
    const updatedRecipient = { name: "Updated Recipient", phone: "+233250222222" };
    await amend(otherToken, reference, { sender: updatedContact }).expect(404);
    await amend(token, reference, { pickup: dropoff }).expect(400);
    await amend(token, reference, {}).expect(400);
    const changeKey = randomUUID();
    const payload = { sender: updatedContact, recipient: updatedRecipient, instructions: null };
    const change = await amend(token, reference, payload, changeKey).expect(200);
    expect(change.body.data).toMatchObject({ sender: updatedContact, recipient: updatedRecipient, price, pickup, dropoff, parcel });
    expect((await request(app).get(`${bookings}/${reference}`).set("Authorization", token).expect(200)).body.data.recipient).toEqual(updatedRecipient);
    expect((await amend(token, reference, payload, changeKey).expect(200)).body).toEqual(change.body);
    await amend(token, reference, { instructions: "Different update" }, changeKey).expect(409);
    expect((await create(token, quoteId, key).expect(201)).body).toEqual(created.body);
    const stored = await database.client.deliveryRequest.findUniqueOrThrow({ where: { reference }, include: { payment: true } });
    expect(stored.quoteId).toBe(quoteId);
    expect(stored.payment?.amountMinor).toBe(1300n);
    expect(await database.client.accountAuditEvent.count({ where: { targetId: stored.id, actorId: owner.id } })).toBeGreaterThan(0);
    const rider = await fixture("rider");
    const dispatcher = await fixture("admin", ["dispatch_staff"]);
    const assignment = await database.client.riderAssignment.create({ data: {
      deliveryId: stored.id, riderId: rider.rider!.id, assignedByAdminId: dispatcher.administrator!.id,
    } });
    await amend(token, reference, { instructions: "Already assigned" }).expect(409);
    await database.client.riderAssignment.update({ where: { id: assignment.id }, data: { endedAt: new Date(Date.now()+1000) } });
    await amend(token, reference, { instructions: "Previously assigned" }).expect(409);
    expect((await amend(token, reference, payload, changeKey).expect(200)).body).toEqual(change.body);
  });
});
