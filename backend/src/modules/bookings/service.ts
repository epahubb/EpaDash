import { randomUUID, createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { HttpError } from "../../middleware/errors.js";
import { audit, forbidden, notFound, requireCurrentRole, type AuditContext } from "../accounts/service.js";
import { lockAccount } from "../auth/service.js";
import { retryRolledBackTransaction } from "../businesses/service.js";
import { quoteSnapshot, rateConfiguration, type Address, type QuoteInput, type BookingInput, type UpdateInput, type Pagination } from "./validation.js";

type RoutingAdapter = (pickup: Address, dropoff: Address) => Promise<number | null>;
type Owner = { customerId: string | null; businessId: string | null };
const quoteLifetime = 15 * 60 * 1000;
const idempotencyLifetime = 24 * 60 * 60 * 1000;
const deliveryInclude = {
  payment: true, parcel: true, contacts: true, addresses: true,
} satisfies Prisma.DeliveryRequestInclude;
type Delivery = Prisma.DeliveryRequestGetPayload<{ include: typeof deliveryInclude }>;

function unavailable() {
  return new HttpError(503, "QUOTE_UNAVAILABLE", "A delivery quote cannot currently be calculated.");
}
function conflict(message: string, code = "BOOKING_CONFLICT") {
  return new HttpError(409, code, message);
}
function fingerprint(input: object) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

function calculateAmount(rate: { baseFareMinor: number; perKmMinor: number; minimumFareMinor: number }, distance: number) {
  const fare = BigInt(rate.baseFareMinor) + (BigInt(distance) * BigInt(rate.perKmMinor) + 999n) / 1000n;
  return fare > BigInt(rate.minimumFareMinor) ? fare : BigInt(rate.minimumFareMinor);
}

async function getOwner(db: Prisma.TransactionClient, actorId: string, businessId?: string, lock = false, deny = forbidden): Promise<Owner> {
  if (businessId) {
    if (lock) await db.$queryRaw`SELECT "id" FROM "business_client" WHERE "id" = ${businessId}::uuid FOR UPDATE`;
    await requireCurrentRole(db, actorId, "business");
    const business = await db.businessClient.findFirst({ where: { id: businessId, designatedAccountId: actorId, statusCode: "active" }, select: { id: true } });
    if (!business) throw deny();
    return { customerId: null, businessId };
  }
  await requireCurrentRole(db, actorId, "customer");
  const customer = await db.customer.findUnique({ where: { accountId: actorId }, select: { id: true } });
  if (!customer) throw forbidden();
  return { customerId: customer.id, businessId: null };
}

function ownerWhere(actorId: string): Prisma.DeliveryRequestWhereInput {
  const activeAccount = { statusCode: "active", emailVerifiedAt: { not: null }, credentialSetupRequired: false };
  return { OR: [
    { customer: { accountId: actorId, account: { ...activeAccount, roles: { some: { role: { code: "customer" } } } } } },
    { business: { designatedAccountId: actorId, statusCode: "active", designatedAccount: { ...activeAccount, roles: { some: { role: { code: "business" } } } } } },
  ] };
}

async function lockOwnedBooking(tx: Prisma.TransactionClient, actorId: string, deliveryReference: string) {
  const row = await tx.deliveryRequest.findFirst({ where: { reference: deliveryReference, ...ownerWhere(actorId) }, select: { id: true, businessId: true } });
  if (!row) throw notFound();
  await getOwner(tx, actorId, row.businessId ?? undefined, true, notFound);
  await tx.$queryRaw`SELECT "id" FROM "delivery_request" WHERE "id" = ${row.id}::uuid FOR UPDATE`;
  const delivery = await tx.deliveryRequest.findFirst({ where: { id: row.id, ...ownerWhere(actorId) }, include: deliveryInclude });
  if (!delivery) throw notFound();
  return delivery;
}

type BookingSummary = Pick<Delivery, "reference" | "currentStatusCode" | "createdAt" | "businessId" | "payment">;

function bookingView(row: BookingSummary) {
  if (!row.payment) throw conflict("This historical booking has incomplete payment information.", "BOOKING_INCOMPLETE");
  const amountMinor = Number(row.payment.amountMinor);
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw conflict("Booking price is outside the supported range.", "BOOKING_INCOMPLETE");
  return {
    deliveryReference: row.reference, status: row.currentStatusCode,
    paymentMethod: row.payment.method, price: { amountMinor, currency: row.payment.currency },
    createdAt: row.createdAt.toISOString(), ...(row.businessId && { businessId: row.businessId }),
  };
}
function addressView(row: Delivery["addresses"][number]) {
  return { line1: row.line1, locality: row.locality,
    ...(row.latitude !== null && row.longitude !== null && { latitude: Number(row.latitude), longitude: Number(row.longitude) }) };
}
function detailView(row: Delivery) {
  const pickup = row.addresses.find((address) => address.purpose === "pickup");
  const dropoff = row.addresses.find((address) => address.purpose === "dropoff");
  const sender = row.contacts.find((contact) => contact.purpose === "sender");
  const recipient = row.contacts.find((contact) => contact.purpose === "recipient");
  const parcel = row.parcel;
  if (!pickup || !dropoff || !sender || !recipient || !parcel) throw conflict("This historical booking has incomplete delivery snapshots.", "BOOKING_INCOMPLETE");
  return { ...bookingView(row), pickup: addressView(pickup), dropoff: addressView(dropoff),
    parcel: { description: parcel.description, category: parcel.category,
      ...(parcel.weightGrams !== null && { weightGrams: parcel.weightGrams }),
      ...(parcel.lengthCm !== null && parcel.widthCm !== null && parcel.heightCm !== null && { dimensionsCm: { length: parcel.lengthCm, width: parcel.widthCm, height: parcel.heightCm } }) },
    sender: { name: sender.name, phone: sender.phone }, recipient: { name: recipient.name, phone: recipient.phone },
    instructions: row.instructions };
}

async function replay(tx: Prisma.TransactionClient, context: AuditContext, operation: string, key: string, hash: string) {
  const record = await tx.idempotencyRecord.findUnique({ where: { accountId_operation_requestKey: { accountId: context.actorId, operation, requestKey: key } } });
  if (!record) return undefined;
  if (record.requestHash !== hash) throw conflict("The idempotency key has already been used with different data.", "IDEMPOTENCY_CONFLICT");
  await lockOwnedBooking(tx, context.actorId, record.resourceReference);
  return record.responseBody;
}

async function saveReplay(tx: Prisma.TransactionClient, context: AuditContext, operation: string, key: string, hash: string, status: number, row: Delivery, response: Prisma.InputJsonValue) {
  await tx.idempotencyRecord.create({ data: {
    accountId: context.actorId, operation, requestKey: key, requestHash: hash, responseStatus: status,
    responseBody: response, resourceReference: row.reference, expiresAt: new Date(Date.now() + idempotencyLifetime),
  } });
}

export function createBookingService(db: PrismaClient, routeDistance: RoutingAdapter) {
  return {
    async createQuote(context: AuditContext, input: QuoteInput) {
      await getOwner(db, context.actorId, input.businessId);
      let distance: number | null;
      try { distance = await routeDistance(input.pickup, input.dropoff); } catch { throw unavailable(); }
      if (distance === null || !Number.isSafeInteger(distance) || distance < 0) throw unavailable();
      return retryRolledBackTransaction(() => db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        const owner = await getOwner(tx, context.actorId, input.businessId, true);
        const now = new Date();
        const rate = await tx.pricingRuleVersion.findFirst({ where: {
          ruleCode: "courier-standard", currency: "GHS", effectiveFrom: { lte: now },
          OR: [{ retiredAt: null }, { retiredAt: { gt: now } }],
        }, orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }] });
        const config = rateConfiguration.safeParse(rate?.configuration);
        if (!rate || !config.success) throw unavailable();
        const rule = config.data;
        const serviceLocalities = rule.serviceLocalities.map((locality) => locality.toLowerCase());
        if (![input.pickup, input.dropoff].every((point) => serviceLocalities.includes(point.locality.toLowerCase()))) throw unavailable();
        if ((input.parcel.weightGrams ?? 0) > rule.maxWeightGrams || Object.values(input.parcel.dimensionsCm ?? {}).some((dimension) => dimension > rule.maxDimensionCm)) {
          throw new HttpError(400, "INVALID_REQUEST", "Parcel exceeds the configured weight or dimension limit.");
        }
        const amount = calculateAmount(rule, distance);
        if (amount > BigInt(Number.MAX_SAFE_INTEGER)) throw unavailable();
        const quote = await tx.deliveryQuote.create({ data: {
          ...owner, requestedByAccountId: context.actorId, rateVersionId: rate.id,
          inputSnapshot: { ...input, distanceMetres: distance, owner }, amountMinor: amount, currency: "GHS",
          createdAt: now, expiresAt: new Date(now.getTime() + quoteLifetime),
        } });
        return { quoteId: quote.id, price: { amountMinor: Number(amount), currency: "GHS" }, expiresAt: quote.expiresAt.toISOString() };
      }));
    },

    async createBooking(context: AuditContext, key: string, input: BookingInput) {
      const hash = fingerprint(input);
      return retryRolledBackTransaction(() => db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        const owner = await getOwner(tx, context.actorId, input.businessId, true);
        const prior = await replay(tx, context, "booking.create", key, hash);
        if (prior !== undefined) return prior;
        await tx.$queryRaw`SELECT "id" FROM "delivery_quote" WHERE "id" = ${input.quoteId}::uuid FOR UPDATE`;
        const quote = await tx.deliveryQuote.findUnique({ where: { id: input.quoteId }, include: {
          delivery: { select: { id: true } }, rateVersion: { select: { configuration: true, currency: true, ruleCode: true } },
        } });
        if (!quote || quote.requestedByAccountId !== context.actorId || quote.businessId !== owner.businessId || quote.customerId !== owner.customerId) throw conflict("Quote is unavailable.", "QUOTE_UNAVAILABLE");
        if (quote.delivery || quote.expiresAt <= new Date() || quote.currency !== "GHS"
            || quote.amountMinor < 0n || quote.amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
          throw conflict("Quote has expired, has already been used, or has unsupported pricing.", "QUOTE_UNAVAILABLE");
        }
        if (!quote.inputSnapshot || typeof quote.inputSnapshot !== "object" || Array.isArray(quote.inputSnapshot)) {
          throw conflict("Quote does not contain complete delivery details.", "QUOTE_UNAVAILABLE");
        }
        const { owner: snapshotOwner, ...snapshot } = quote.inputSnapshot as Prisma.JsonObject;
        const parsed = quoteSnapshot.safeParse(snapshot);
        if (!parsed.success || (parsed.data.businessId ?? null) !== owner.businessId
            || !snapshotOwner || typeof snapshotOwner !== "object" || Array.isArray(snapshotOwner)
            || snapshotOwner.customerId !== owner.customerId || snapshotOwner.businessId !== owner.businessId) {
          throw conflict("Quote does not contain a complete delivery snapshot.", "QUOTE_UNAVAILABLE");
        }
        const { pickup, dropoff, parcel } = parsed.data;
        const rate = rateConfiguration.safeParse(quote.rateVersion.configuration);
        if (!rate.success || quote.rateVersion.ruleCode !== "courier-standard" || quote.rateVersion.currency !== "GHS"
            || calculateAmount(rate.data, parsed.data.distanceMetres) !== quote.amountMinor) {
          throw conflict("Quote has unsupported pricing terms.", "QUOTE_UNAVAILABLE");
        }
        const status = input.paymentMethod === "cash" ? "awaiting_assignment" : "awaiting_payment";
        const now = new Date();
        const row = await tx.deliveryRequest.create({ data: {
          ...owner, reference: "ED-" + randomUUID().replace(/-/g, "").toUpperCase(), quoteId: quote.id,
          placedByAccountId: context.actorId, currentStatusCode: status, instructions: input.instructions,
          addresses: { create: [{ ...pickup, purpose: "pickup" }, { ...dropoff, purpose: "dropoff" }] },
          parcel: { create: { description: parcel.description, category: parcel.category, weightGrams: parcel.weightGrams,
            lengthCm: parcel.dimensionsCm?.length, widthCm: parcel.dimensionsCm?.width, heightCm: parcel.dimensionsCm?.height } },
          contacts: { create: [{ ...input.sender, purpose: "sender" }, { ...input.recipient, purpose: "recipient" }] },
          payment: { create: { method: input.paymentMethod, amountMinor: quote.amountMinor, currency: quote.currency, collectionState: "pending" } },
          statusEvents: { create: { actorAccountId: context.actorId, sequenceNo: 1, statusCode: status, occurredAt: now, recordedAt: now,
            notificationEvents: { create: { eventCode: "booking.created" } } } },
        }, include: deliveryInclude });
        const response = bookingView(row);
        await saveReplay(tx, context, "booking.create", key, hash, 201, row, response);
        return response;
      }));
    },

    async listBookings(actorId: string, input: Pagination) {
      const account = await db.account.findFirst({ where: {
        id: actorId, statusCode: "active", emailVerifiedAt: { not: null }, credentialSetupRequired: false,
        roles: { some: { role: { code: { in: ["customer", "business"] } } } },
      }, select: { id: true } });
      if (!account) throw forbidden();
      const scope = ownerWhere(actorId);
      const complete: Prisma.DeliveryRequestWhereInput = { AND: [scope, {
        payment: { is: { amountMinor: { gte: 0n, lte: BigInt(Number.MAX_SAFE_INTEGER) } } }, parcel: { isNot: null },
      }, { addresses: { some: { purpose: "pickup" } } }, { addresses: { some: { purpose: "dropoff" } } },
      { contacts: { some: { purpose: "sender" } } }, { contacts: { some: { purpose: "recipient" } } }] };
      const cursor = input.cursor ? await db.deliveryRequest.findFirst({ where: { ...complete, id: input.cursor }, select: { id: true } }) : null;
      if (input.cursor && !cursor) throw new HttpError(400, "INVALID_REQUEST", "Invalid booking cursor.");
      const rows = await db.deliveryRequest.findMany({
        where: complete,
        ...(cursor && { cursor: { id: cursor.id }, skip: 1 }),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: input.limit + 1,
        select: { id: true, reference: true, currentStatusCode: true, createdAt: true, businessId: true, payment: true },
      });
      const items = rows.slice(0, input.limit);
      return { items: items.map(bookingView), page: rows.length > input.limit ? { nextCursor: items[items.length - 1].id } : {} };
    },

    async getBooking(actorId: string, deliveryReference: string) {
      const owned = await db.deliveryRequest.findFirst({ where: { reference: deliveryReference, ...ownerWhere(actorId) }, include: deliveryInclude });
      if (owned) return detailView(owned);
      const dispatcher = await db.administrator.findFirst({ where: { accountId: actorId, account: {
        statusCode: "active", emailVerifiedAt: { not: null }, credentialSetupRequired: false,
        AND: [{ roles: { some: { role: { code: "admin" } } } }, { roles: { some: { role: { permissions: { some: { permissionCode: "dispatch:manage" } } } } } }],
      } }, select: { id: true } });
      if (dispatcher) {
        const booking = await db.deliveryRequest.findFirst({ where: { reference: deliveryReference, currentStatusCode: "awaiting_assignment",
          payment: { OR: [{ method: "cash" }, { method: "online", collectionState: "collected" }] },
          assignments: { none: { endedAt: null } },
        }, include: deliveryInclude });
        if (booking) return detailView(booking);
      }
      throw notFound();
    },

    async updateBooking(context: AuditContext, deliveryReference: string, key: string, input: UpdateInput) {
      const hash = fingerprint({ deliveryReference, ...input });
      return retryRolledBackTransaction(() => db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        const row = await lockOwnedBooking(tx, context.actorId, deliveryReference);
        const prior = await replay(tx, context, "booking.update", key, hash);
        if (prior !== undefined) return prior;
        const assignment = await tx.riderAssignment.findFirst({ where: { deliveryId: row.id }, select: { id: true } });
        if (!["awaiting_payment", "awaiting_assignment"].includes(row.currentStatusCode) || assignment) throw conflict("Booking details can only be updated before the first assignment.");
        detailView(row);
        if (input.sender) await tx.deliveryContact.update({ where: { deliveryId_purpose: { deliveryId: row.id, purpose: "sender" } }, data: input.sender });
        if (input.recipient) await tx.deliveryContact.update({ where: { deliveryId_purpose: { deliveryId: row.id, purpose: "recipient" } }, data: input.recipient });
        const updated = await tx.deliveryRequest.update({ where: { id: row.id }, data: { instructions: input.instructions }, include: deliveryInclude });
        await audit(tx, context, { targetType: "delivery", targetId: row.id, action: "contacts.updated" });
        const response = detailView(updated);
        await saveReplay(tx, context, "booking.update", key, hash, 200, updated, response);
        return response;
      }));
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
