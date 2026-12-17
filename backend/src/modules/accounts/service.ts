import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { HttpError } from "../../middleware/errors.js";
import { canAuthenticate, isPublicRole, lockAccount } from "../auth/service.js";

export const permissions = {
  readAccounts: "accounts:read",
  manageAccountStatus: "accounts:status",
  verifyRiders: "riders:verify",
  verifyBusinesses: "businesses:verify",
} as const;

type StaffPermission = typeof permissions[keyof typeof permissions];
type AuditContext = { actorId: string; requestId: string };
type PageInput = { cursor?: string; limit: number };
type AccountStatus = "active" | "inactive" | "suspended";

export function forbidden() {
  return new HttpError(403, "FORBIDDEN", "This operation is forbidden.");
}

function notFound() {
  return new HttpError(404, "NOT_FOUND", "The requested resource was not found.");
}

function conflict(message: string) {
  return new HttpError(409, "ACCOUNT_STATE_CONFLICT", message);
}

const publicAccountSelect = {
  id: true, displayName: true, emailNormalized: true, statusCode: true,
  roles: { select: { role: { select: { code: true } } } },
} satisfies Prisma.AccountSelect;

function accountView(account: Prisma.AccountGetPayload<{ select: typeof publicAccountSelect }>) {
  return {
    accountId: account.id, name: account.displayName, email: account.emailNormalized,
    roles: account.roles.map(({ role }) => role.code).filter(isPublicRole).sort(),
  };
}

const customerSelect = {
  id: true, phone: true, account: { select: { displayName: true, emailNormalized: true } },
} satisfies Prisma.CustomerSelect;

function customerView(customer: Prisma.CustomerGetPayload<{ select: typeof customerSelect }>) {
  return { customerId: customer.id, name: customer.account.displayName, email: customer.account.emailNormalized,
    ...(customer.phone !== null && { phone: customer.phone }) };
}

const riderSelect = {
  id: true, available: true, account: { select: { displayName: true } },
  verifications: { orderBy: [{ decidedAt: "desc" }, { id: "desc" }], take: 1,
    select: { decisionCode: true, decidedAt: true, reason: true, reviewerId: true } },
} satisfies Prisma.RiderSelect;

function riderView(rider: Prisma.RiderGetPayload<{ select: typeof riderSelect }>) {
  return { riderId: rider.id, name: rider.account.displayName, available: rider.available,
    verificationStatus: rider.verifications[0]?.decisionCode ?? "pending" };
}

const businessSelect = { id: true, name: true, contactEmail: true } satisfies Prisma.BusinessClientSelect;

function businessView(business: Prisma.BusinessClientGetPayload<{ select: typeof businessSelect }>) {
  return { businessId: business.id, name: business.name, contactEmail: business.contactEmail };
}

const invitationSelect = {
  accountId: true, companyName: true, contactEmail: true, account: { select: { emailVerifiedAt: true } },
  verification: { select: { decisionCode: true, businessId: true, decidedAt: true } },
} satisfies Prisma.AuthBusinessInvitationSelect;

function invitationView(invitation: Prisma.AuthBusinessInvitationGetPayload<{ select: typeof invitationSelect }>) {
  return {
    accountId: invitation.accountId, companyName: invitation.companyName, contactEmail: invitation.contactEmail,
    accountEmailVerified: invitation.account.emailVerifiedAt !== null,
    verificationStatus: invitation.verification?.decisionCode ?? "pending",
    ...(invitation.verification?.businessId && { businessId: invitation.verification.businessId }),
    ...(invitation.verification && { decidedAt: invitation.verification.decidedAt }),
  };
}

function page<T, K extends keyof T>(rows: T[], limit: number, key: K, project: (row: T) => unknown) {
  const items = rows.slice(0, limit);
  return { items: items.map(project), page: rows.length > limit ? { nextCursor: items[limit - 1][key] } : {} };
}

async function requireCurrentStaff(db: Prisma.TransactionClient, accountId: string, permission: StaffPermission) {
  const staff = await db.administrator.findFirst({
    where: { accountId, account: {
      statusCode: "active", emailVerifiedAt: { not: null }, credentialSetupRequired: false,
      AND: [
        { roles: { some: { role: { code: "admin" } } } },
        { roles: { some: { role: { permissions: { some: { permissionCode: permission } } } } } },
      ],
    } },
    select: { id: true },
  });
  if (!staff) throw forbidden();
  return staff.id;
}

async function lockStaffAndTarget(tx: Prisma.TransactionClient, actorId: string, targetId: string) {
  await tx.$queryRaw`SELECT "id" FROM "account" WHERE "id" IN (${actorId}::uuid, ${targetId}::uuid)
    ORDER BY "id" FOR UPDATE`;
}

async function requireCurrentRole(tx: Prisma.TransactionClient, accountId: string, code: "customer" | "rider" | "business") {
  const account = await tx.account.findFirst({
    where: { id: accountId, roles: { some: { role: { code } } } },
    select: { statusCode: true, emailVerifiedAt: true, credentialSetupRequired: true },
  });
  if (!account || !canAuthenticate(account)) throw forbidden();
}

function audit(tx: Prisma.TransactionClient, context: AuditContext, event: {
  targetType: string; targetId: string; action: string; decision?: string; reason?: string;
}) {
  return tx.accountAuditEvent.create({ data: { ...context, ...event } });
}

export function createAccountService(db: PrismaClient) {
  return {
    async getCustomer(actorId: string) {
      const customer = await db.customer.findUnique({ where: { accountId: actorId }, select: customerSelect });
      if (!customer) throw forbidden();
      return customerView(customer);
    },

    async updateCustomer(context: AuditContext, input: { name?: string; phone?: string }) {
      return db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        await requireCurrentRole(tx, context.actorId, "customer");
        const customer = await tx.customer.findUnique({ where: { accountId: context.actorId }, select: { id: true } });
        if (!customer) throw forbidden();
        if (input.name !== undefined) {
          await tx.account.update({ where: { id: context.actorId }, data: { displayName: input.name } });
        }
        if (input.phone !== undefined) {
          await tx.customer.update({ where: { id: customer.id }, data: { phone: input.phone } });
        }
        await audit(tx, context, { targetType: "customer", targetId: customer.id, action: "profile.updated" });
        return customerView(await tx.customer.findUniqueOrThrow({ where: { id: customer.id }, select: customerSelect }));
      });
    },

    async getRider(actorId: string) {
      const rider = await db.rider.findUnique({ where: { accountId: actorId }, select: riderSelect });
      if (!rider) throw forbidden();
      return riderView(rider);
    },

    async updateAvailability(context: AuditContext, available: boolean) {
      return db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        await requireCurrentRole(tx, context.actorId, "rider");
        const rider = await tx.rider.findUnique({ where: { accountId: context.actorId }, select: { id: true } });
        if (!rider) throw forbidden();
        const updated = await tx.rider.update({ where: { id: rider.id }, select: riderSelect,
          data: { available, availabilityUpdatedAt: new Date() } });
        await audit(tx, context, { targetType: "rider", targetId: rider.id, action: "availability.updated" });
        return riderView(updated);
      });
    },

    async getBusiness(actorId: string, id: string) {
      const business = await db.businessClient.findFirst({
        where: { id, designatedAccountId: actorId, statusCode: "active" }, select: businessSelect,
      });
      if (!business) throw notFound();
      return businessView(business);
    },

    async updateBusiness(context: AuditContext, id: string, input: { name?: string; contactEmail?: string }) {
      return db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        await requireCurrentRole(tx, context.actorId, "business");
        const rows = await tx.businessClient.updateManyAndReturn({
          where: { id, designatedAccountId: context.actorId, statusCode: "active" }, data: input, select: businessSelect,
        });
        if (!rows[0]) throw notFound();
        await audit(tx, context, { targetType: "business", targetId: id, action: "profile.updated" });
        return businessView(rows[0]);
      });
    },

    async listAccounts(input: PageInput) {
      const accounts = await db.account.findMany({
        where: input.cursor ? { id: { gt: input.cursor } } : undefined,
        orderBy: { id: "asc" }, take: input.limit + 1, select: publicAccountSelect,
      });
      return page(accounts, input.limit, "id", accountView);
    },

    async setAccountStatus(context: AuditContext, id: string, input: { status: AccountStatus; reason: string }) {
      if (context.actorId === id) throw forbidden();
      return db.$transaction(async (tx) => {
        await lockStaffAndTarget(tx, context.actorId, id);
        await requireCurrentStaff(tx, context.actorId, permissions.manageAccountStatus);
        const target = await tx.account.findUnique({ where: { id } });
        if (!target) throw notFound();
        const status = input.status === "active" && (!target.emailVerifiedAt || target.credentialSetupRequired)
          ? "pending_verification" : input.status;
        if (status !== target.statusCode) {
          await tx.account.update({ where: { id }, data: { statusCode: status } });
          if (status !== "active") {
            await tx.authSession.updateMany({ where: { accountId: id, revokedAt: null }, data: { revokedAt: new Date() } });
          }
          await audit(tx, context, { targetType: "account", targetId: id, action: "status.changed", decision: status, reason: input.reason });
        }
        return { accountId: id, status };
      });
    },

    async setRiderVerification(context: AuditContext, riderId: string, input: { verified: boolean; reason?: string }) {
      return db.$transaction(async (tx) => {
        await lockAccount(tx, context.actorId);
        const reviewerId = await requireCurrentStaff(tx, context.actorId, permissions.verifyRiders);
        await tx.$queryRaw`SELECT "id" FROM "rider" WHERE "id" = ${riderId}::uuid FOR UPDATE`;
        const rider = await tx.rider.findUnique({ where: { id: riderId }, select: riderSelect });
        if (!rider) throw notFound();
        const decisionCode = input.verified ? "approved" : "rejected";
        const prior = rider.verifications[0];
        if (prior?.decisionCode === decisionCode && prior.reason === (input.reason ?? null) && prior.reviewerId === reviewerId) {
          return riderView(rider);
        }
        const decidedAt = new Date(Math.max(Date.now(), prior ? prior.decidedAt.getTime() + 1 : 0));
        await tx.riderVerification.create({ data: { riderId, reviewerId, decisionCode, reason: input.reason, decidedAt } });
        await audit(tx, context, { targetType: "rider", targetId: riderId, action: "verification.decided", decision: decisionCode, reason: input.reason });
        return riderView(await tx.rider.findUniqueOrThrow({ where: { id: riderId }, select: riderSelect }));
      });
    },

    async listBusinessInvitations(input: PageInput) {
      const invitations = await db.authBusinessInvitation.findMany({
        where: input.cursor ? { accountId: { gt: input.cursor } } : undefined,
        orderBy: { accountId: "asc" }, take: input.limit + 1, select: invitationSelect,
      });
      return page(invitations, input.limit, "accountId", invitationView);
    },

    async setBusinessVerification(context: AuditContext, accountId: string, input: { verified: boolean; reason: string }) {
      if (context.actorId === accountId) throw forbidden();
      return db.$transaction(async (tx) => {
        await lockStaffAndTarget(tx, context.actorId, accountId);
        const reviewerId = await requireCurrentStaff(tx, context.actorId, permissions.verifyBusinesses);
        const invitation = await tx.authBusinessInvitation.findUnique({
          where: { accountId }, include: { account: true, verification: true },
        });
        if (!invitation) throw notFound();
        const decisionCode = input.verified ? "approved" : "rejected";
        if (invitation.verification && (invitation.verification.decisionCode !== decisionCode
            || invitation.verification.reason !== input.reason)) {
          throw conflict("The business invitation has already been decided.");
        }
        if (!invitation.verification) {
          let businessId: string | undefined;
          if (input.verified) {
            if (!canAuthenticate(invitation.account)) throw conflict("The invited account must be active and email verified.");
            const business = await tx.businessClient.create({ data: {
              designatedAccountId: accountId, name: invitation.companyName,
              contactEmail: invitation.contactEmail, statusCode: "active",
            }, select: { id: true } });
            businessId = business.id;
            const role = await tx.role.findUniqueOrThrow({ where: { code: "business" }, select: { id: true } });
            await tx.accountRole.upsert({ where: { accountId_roleId: { accountId, roleId: role.id } },
              create: { accountId, roleId: role.id }, update: {} });
          }
          await tx.businessVerification.create({
            data: { accountId, reviewerId, businessId, decisionCode, reason: input.reason },
          });
          await audit(tx, context, { targetType: "business_invitation", targetId: accountId,
            action: "verification.decided", decision: decisionCode, reason: input.reason });
        }
        return invitationView(await tx.authBusinessInvitation.findUniqueOrThrow({ where: { accountId }, select: invitationSelect }));
      });
    },
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
