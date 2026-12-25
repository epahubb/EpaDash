import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { HttpError } from "../../middleware/errors.js";
import { canAuthenticate, lockAccount } from "../auth/service.js";
import { audit, forbidden, lockStaffAndTarget, notFound, page, permissions, requireCurrentRole, requireCurrentStaff,
  type AuditContext, type PageInput } from "../accounts/service.js";

export type ApplicationInput = {
  companyName: string; registrationJurisdiction: string; registrationNumber: string;
  contactPerson: string; contactEmail: string; contactPhone: string; businessAddress: string;
  certificate: Buffer;
};

const applicationSelect = {
  id: true, accountId: true, companyName: true, registrationJurisdiction: true, registrationNumber: true,
  contactPerson: true, contactEmail: true, contactPhone: true, businessAddress: true, certificateSha256: true,
  statusCode: true, createdAt: true, businessId: true, decidedAt: true, decisionReason: true,
} satisfies Prisma.BusinessApplicationSelect;

type Application = Prisma.BusinessApplicationGetPayload<{ select: typeof applicationSelect }>;

function applicationView(app: Application) {
  return {
    applicationId: app.id, accountId: app.accountId, companyName: app.companyName,
    registrationJurisdiction: app.registrationJurisdiction, registrationNumber: app.registrationNumber,
    contactPerson: app.contactPerson, contactEmail: app.contactEmail, contactPhone: app.contactPhone,
    businessAddress: app.businessAddress, certificateSha256: app.certificateSha256,
    verificationStatus: app.statusCode, createdAt: app.createdAt,
    ...(app.businessId && { businessId: app.businessId }),
    ...(app.decidedAt && { decidedAt: app.decidedAt }),
    ...(app.decisionReason && { decisionReason: app.decisionReason }),
  };
}

const registrationSelect = {
  id: true, name: true, contactEmail: true, registrationJurisdiction: true, registrationNumber: true,
  contactPerson: true, contactPhone: true, businessAddress: true,
} satisfies Prisma.BusinessClientSelect;

function registrationView(business: Prisma.BusinessClientGetPayload<{ select: typeof registrationSelect }>) {
  const { id, ...details } = business;
  return { businessId: id, ...details };
}

function conflict(message = "A business application or company with these registration details already exists.") {
  return new HttpError(409, "BUSINESS_CONFLICT", message);
}

function sha256(value: Buffer | string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function retryRolledBackTransaction<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      // These Prisma and PostgreSQL codes establish that the transaction rolled back.
      const rolledBack = error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2034"
        || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))));
      if (!rolledBack || attempt >= 2) throw error;
      await delay(25 * 2 ** attempt);
    }
  }
}

async function lockCompany(tx: Prisma.TransactionClient, jurisdiction: string, number: string) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${jurisdiction + ":" + number}, 0))::text`;
}

async function requireApplicant(tx: Prisma.TransactionClient, actorId: string) {
  const actor = await tx.account.findUnique({
    where: { id: actorId },
    select: { statusCode: true, emailVerifiedAt: true, credentialSetupRequired: true,
      businessInvitation: { select: { accountId: true } }, designatedBusinesses: { take: 1, select: { id: true } } },
  });
  if (!actor || !canAuthenticate(actor) || (!actor.businessInvitation && !actor.designatedBusinesses.length)) throw forbidden();
}

export function createBusinessService(db: PrismaClient) {
  return {
    async submit(context: AuditContext, key: string, input: ApplicationInput) {
      const { certificate, ...details } = input;
      const certificateSha256 = sha256(certificate);
      const requestFingerprint = sha256(JSON.stringify([details.companyName, details.registrationJurisdiction,
        details.registrationNumber, details.contactPerson, details.contactEmail, details.contactPhone,
        details.businessAddress, certificateSha256]));
      try {
        return await retryRolledBackTransaction(() => db.$transaction(async (tx) => {
          await lockAccount(tx, context.actorId);
          await requireApplicant(tx, context.actorId);
          const previous = await tx.businessApplication.findUnique({
            where: { accountId_idempotencyKey: { accountId: context.actorId, idempotencyKey: key } },
            select: { ...applicationSelect, requestFingerprint: true },
          });
          if (previous) {
            if (previous.requestFingerprint !== requestFingerprint) throw conflict("The idempotency key was already used for different registration details.");
            return applicationView({ ...previous, statusCode: "pending", businessId: null, decidedAt: null, decisionReason: null });
          }
          await lockCompany(tx, details.registrationJurisdiction, details.registrationNumber);
          const identity = { registrationJurisdiction: details.registrationJurisdiction, registrationNumber: details.registrationNumber };
          const approved = await tx.businessClient.findUnique({ where: { registrationJurisdiction_registrationNumber: identity }, select: { id: true } });
          const pending = await tx.businessApplication.findFirst({ where: { ...identity, statusCode: "pending" }, select: { id: true } });
          if (approved || pending) throw conflict();
          const app = await tx.businessApplication.create({ data: {
            ...details, accountId: context.actorId, idempotencyKey: key, requestFingerprint, certificate: Uint8Array.from(certificate), certificateSha256,
          }, select: applicationSelect });
          await audit(tx, context, { targetType: "business_application", targetId: app.id, action: "application.submitted" });
          return applicationView(app);
        }));
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw conflict();
        throw error;
      }
    },

    async listApplications(input: PageInput, actorId?: string) {
      const rows = await db.businessApplication.findMany({
        where: { ...(actorId && { accountId: actorId }), ...(input.cursor && { id: { gt: input.cursor } }) },
        orderBy: { id: "asc" }, take: input.limit + 1, select: applicationSelect,
      });
      return page(rows, input.limit, "id", applicationView);
    },

    async getApplication(actorId: string, id: string) {
      const app = await db.businessApplication.findFirst({ where: { id, accountId: actorId }, select: applicationSelect });
      if (!app) throw notFound();
      return applicationView(app);
    },

    async certificate(context: AuditContext, id: string) {
      return retryRolledBackTransaction(() => db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        await requireCurrentStaff(tx, context.actorId, permissions.verifyBusinesses);
        const app = await tx.businessApplication.findUnique({ where: { id }, select: { certificate: true } });
        if (!app) throw notFound();
        await audit(tx, context, { targetType: "business_application", targetId: id, action: "certificate.read" });
        return Buffer.from(app.certificate);
      }));
    },

    async decide(context: AuditContext, id: string, input: { verified: boolean; reason: string }) {
      const target = await db.businessApplication.findUnique({ where: { id }, select: { accountId: true } });
      if (!target) throw notFound();
      if (target.accountId === context.actorId) throw forbidden();
      try {
        return await retryRolledBackTransaction(() => db.$transaction(async (tx) => {
          await lockStaffAndTarget(tx, context.actorId, target.accountId);
          const reviewerId = await requireCurrentStaff(tx, context.actorId, permissions.verifyBusinesses);
          const app = await tx.businessApplication.findUniqueOrThrow({
            where: { id }, select: { ...applicationSelect, account: {
              select: { statusCode: true, emailVerifiedAt: true, credentialSetupRequired: true },
            } },
          });
          const decision = input.verified ? "approved" : "rejected";
          if (app.statusCode !== "pending") {
            if (app.statusCode === decision && app.decisionReason === input.reason) return applicationView(app);
            throw conflict("This application has already been decided.");
          }
          await lockCompany(tx, app.registrationJurisdiction, app.registrationNumber);
          let businessId: string | undefined;
          if (input.verified) {
            if (!canAuthenticate(app.account)) throw conflict("The applicant account must be active and email verified.");
            const identity = { registrationJurisdiction: app.registrationJurisdiction, registrationNumber: app.registrationNumber };
            if (await tx.businessClient.findUnique({ where: { registrationJurisdiction_registrationNumber: identity }, select: { id: true } })) {
              throw conflict();
            }
            const business = await tx.businessClient.create({ data: {
              ...identity, name: app.companyName, contactEmail: app.contactEmail, contactPerson: app.contactPerson,
              contactPhone: app.contactPhone, businessAddress: app.businessAddress, designatedAccountId: app.accountId, statusCode: "active",
            }, select: { id: true } });
            businessId = business.id;
            const role = await tx.role.findUniqueOrThrow({ where: { code: "business" }, select: { id: true } });
            await tx.accountRole.upsert({ where: { accountId_roleId: { accountId: app.accountId, roleId: role.id } },
              create: { accountId: app.accountId, roleId: role.id }, update: {} });
          }
          const updated = await tx.businessApplication.update({ where: { id }, data: {
            statusCode: decision, reviewerId, businessId, decidedAt: new Date(), decisionReason: input.reason,
          }, select: applicationSelect });
          await audit(tx, context, { targetType: "business_application", targetId: id, action: "verification.decided", decision, reason: input.reason });
          return applicationView(updated);
        }));
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw conflict();
        throw error;
      }
    },

    async getRegistration(actorId: string, id: string) {
      const business = await db.businessClient.findFirst({ where: { id, designatedAccountId: actorId, statusCode: "active" }, select: registrationSelect });
      if (!business) throw notFound();
      return registrationView(business);
    },

    async updateRegistration(context: AuditContext, id: string, input: { contactPerson?: string; contactPhone?: string; businessAddress?: string }) {
      return retryRolledBackTransaction(() => db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        await requireCurrentRole(tx, context.actorId, "business");
        const rows = await tx.businessClient.updateManyAndReturn({
          where: { id, designatedAccountId: context.actorId, statusCode: "active" }, data: input, select: registrationSelect,
        });
        if (!rows[0]) throw notFound();
        await audit(tx, context, { targetType: "business", targetId: id, action: "registration_contact.updated" });
        return registrationView(rows[0]);
      }));
    },

    async setStatus(context: AuditContext, id: string, input: { status: "active" | "inactive"; reason: string }) {
      const target = await db.businessClient.findUnique({ where: { id }, select: { designatedAccountId: true } });
      if (!target) throw notFound();
      if (target.designatedAccountId === context.actorId) throw forbidden();
      return retryRolledBackTransaction(() => db.$transaction(async (tx) => {
        await lockStaffAndTarget(tx, context.actorId, target.designatedAccountId);
        await requireCurrentStaff(tx, context.actorId, permissions.manageBusinessStatus);
        await tx.$queryRaw`SELECT "id" FROM "business_client" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const business = await tx.businessClient.findUniqueOrThrow({ where: { id }, select: { statusCode: true, designatedAccountId: true } });
        if (business.designatedAccountId !== target.designatedAccountId) throw conflict("The designation changed. Retry the operation.");
        if (!["active", "inactive"].includes(business.statusCode)) throw conflict("Only approved businesses can change access status.");
        if (business.statusCode !== input.status) {
          await tx.businessClient.update({ where: { id }, data: { statusCode: input.status } });
          await audit(tx, context, { targetType: "business", targetId: id, action: "status.changed", decision: input.status, reason: input.reason });
        }
        return { businessId: id, status: input.status };
      }));
    },
  };
}

export type BusinessService = ReturnType<typeof createBusinessService>;
