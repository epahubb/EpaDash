import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { HttpError } from "../../middleware/errors.js";
import type { Logger } from "../../middleware/logging.js";
import { createToken, digestToken, hashPassword, tokenPattern, verifyPassword } from "./credentials.js";
import type { AuthEmail, SendAuthEmail } from "./email.js";
import { createAccessTokens } from "./access-tokens.js";

const accessLifetime = 15 * 60;
const refreshLifetimeMs = 14 * 24 * 60 * 60 * 1000;
const challengeLifetimeMs = { EMAIL_VERIFICATION: 24 * 60 * 60 * 1000, PASSWORD_RESET: 30 * 60 * 1000 };
const provisioningRole = "account_provisioner";
const publicRoles = ["customer", "rider", "business", "admin"] as const;
type PublicRole = typeof publicRoles[number];

export function isPublicRole(code: string): code is PublicRole {
  return publicRoles.some((role) => role === code);
}

type ChallengePurpose = AuthEmail["purpose"];
type Registration = {
  name: string;
  email: string;
} & (
  | { role: "customer"; password: string }
  | { role: "admin"; canProvision?: boolean }
  | ({ actorId: string; reason: string } & (
      | { role: "rider" }
      | { role: "business"; companyName: string; contactEmail?: string }
    ))
);

type AccountIdentity = { id: string; displayName: string; emailNormalized: string };
const roleDetails = {
  roles: { include: { role: { include: { permissions: true } } } },
  administrator: true,
} satisfies Prisma.AccountInclude;

function accountData(account: AccountIdentity, roles: PublicRole[]) {
  return { accountId: account.id, name: account.displayName, email: account.emailNormalized, roles };
}

export function canAuthenticate(account: { statusCode: string; emailVerifiedAt: Date | null; credentialSetupRequired: boolean }) {
  return account.statusCode === "active" && account.emailVerifiedAt !== null && !account.credentialSetupRequired;
}

function invalidLogin() {
  return new HttpError(401, "INVALID_CREDENTIALS", "Email or password could not be verified.");
}

function invalidRefresh() {
  return new HttpError(401, "INVALID_REFRESH_TOKEN", "Sign in again.");
}

function invalidChallenge(purpose: ChallengePurpose) {
  return purpose === "PASSWORD_RESET"
    ? new HttpError(400, "INVALID_RESET_REQUEST", "The reset request could not be accepted.")
    : new HttpError(400, "INVALID_VERIFICATION_REQUEST", "The verification request could not be accepted.");
}

// All auth-state mutations on an existing account acquire this row lock first.
export async function lockAccount(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "account" WHERE "id" = ${id}::uuid FOR UPDATE`;
}

async function createChallenge(
  tx: Prisma.TransactionClient, account: AccountIdentity, purpose: ChallengePurpose,
): Promise<AuthEmail> {
  const token = createToken();
  await tx.authChallenge.create({
    data: {
      accountId: account.id,
      purpose,
      emailNormalized: account.emailNormalized,
      tokenHash: digestToken(token),
      expiresAt: new Date(Date.now() + challengeLifetimeMs[purpose]),
    },
  });
  return { to: account.emailNormalized, purpose, token, setPassword: purpose === "EMAIL_VERIFICATION" };
}

export function createAuthService(db: PrismaClient, sendEmail: SendAuthEmail, log: Logger, accessTokenKey: Uint8Array) {
  const accessTokens = createAccessTokens(accessTokenKey);

  async function sessionTokens(accountId: string, sessionId: string, refreshExpiresAt: Date, now: Date) {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const expiresAt = Math.min(issuedAt + accessLifetime, Math.floor(refreshExpiresAt.getTime() / 1000));
    const accessToken = await accessTokens.issue(accountId, sessionId, issuedAt, expiresAt);
    const refreshToken = createToken();
    return {
      body: { accessToken, refreshToken, expiresInSeconds: expiresAt - issuedAt },
      refreshHash: digestToken(refreshToken),
      hashes: { accessHash: digestToken(accessToken), accessExpiresAt: new Date(expiresAt * 1000) },
    };
  }
  // Reply to public recovery requests before the account lookup or mail send.
  function deliver(purpose: ChallengePurpose, work: () => Promise<AuthEmail | undefined>) {
    setImmediate(() => {
      void work().then((message) => message ? sendEmail(message) : undefined)
        .catch(() => log("warn", "auth.email_delivery_failed", { purpose }));
    });
  }

  async function register(input: Registration) {
    const passwordHash = await hashPassword(input.role === "customer" ? input.password : createToken());
    try {
      const { account, challenge } = await db.$transaction(async (tx) => {
        if ("actorId" in input) {
          await lockAccount(tx, input.actorId);
          const actor = await tx.account.findUnique({ where: { id: input.actorId }, include: roleDetails });
          if (!actor?.administrator || !canAuthenticate(actor) || !actor.roles.some(({ role }) => role.code === "admin")
              || !actor.roles.some(({ role }) => role.permissions.some(({ permissionCode }) => permissionCode === "accounts:provision"))) {
            throw new HttpError(403, "FORBIDDEN", "Account provisioning permission is required.");
          }
        }
        const account = await tx.account.create({
          data: {
            emailNormalized: input.email, displayName: input.name, passwordHash, statusCode: "pending_verification",
            credentialSetupRequired: true,
          },
        });
        if (input.role !== "business") {
          const role = await tx.role.findUniqueOrThrow({ where: { code: input.role } });
          await tx.accountRole.create({ data: { accountId: account.id, roleId: role.id } });
        }
        if (input.role === "customer") {
          await tx.customer.create({ data: { accountId: account.id } });
        } else if (input.role === "rider") {
          await tx.rider.create({ data: { accountId: account.id } });
        } else if (input.role === "business") {
          await tx.authBusinessInvitation.create({
            data: { accountId: account.id, companyName: input.companyName, contactEmail: input.contactEmail ?? input.email },
          });
        } else {
          await tx.administrator.create({ data: { accountId: account.id } });
          if (input.canProvision) {
            const grant = await tx.role.findUniqueOrThrow({ where: { code: provisioningRole } });
            await tx.accountRole.create({ data: { accountId: account.id, roleId: grant.id } });
          }
        }
        if ("actorId" in input) {
          await tx.authProvisioningEvent.create({ data: {
            actorId: input.actorId, targetId: account.id, decision: "invited", roleCode: input.role, reason: input.reason,
          } });
        }
        return { account, challenge: await createChallenge(tx, account, "EMAIL_VERIFICATION") };
      });
      deliver("EMAIL_VERIFICATION", async () => challenge);
      return accountData(account, input.role === "business" ? [] : [input.role]);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new HttpError(409, "REGISTRATION_CONFLICT", "Registration cannot be completed with these details.");
      }
      throw error;
    }
  }

  async function login(email: string, password: string) {
    const match = await db.account.findUnique({ where: { emailNormalized: email } });
    const valid = await verifyPassword(password, match?.passwordHash);
    if (!match || !valid) throw invalidLogin();
    return db.$transaction(async (tx) => {
      await lockAccount(tx, match.id);
      const account = await tx.account.findUnique({ where: { id: match.id } });
      if (!account || !canAuthenticate(account) || account.passwordHash !== match.passwordHash) throw invalidLogin();
      const now = new Date();
      const refreshExpiresAt = new Date(now.getTime() + refreshLifetimeMs);
      const sessionId = randomUUID();
      const tokens = await sessionTokens(account.id, sessionId, refreshExpiresAt, now);
      await tx.authSession.create({
        data: {
          id: sessionId, accountId: account.id, refreshExpiresAt, ...tokens.hashes,
          refreshTokens: { create: { tokenHash: tokens.refreshHash } },
        },
      });
      return tokens.body;
    });
  }

  async function refresh(token: string) {
    if (!tokenPattern.test(token)) throw invalidRefresh();
    const refreshHash = digestToken(token);
    const savedToken = await db.authRefreshToken.findUnique({ where: { tokenHash: refreshHash }, include: { session: true } });
    if (!savedToken) throw invalidRefresh();
    return db.$transaction(async (tx) => {
      await lockAccount(tx, savedToken.session.accountId);
      const tokenRecord = await tx.authRefreshToken.findUnique({
        where: { tokenHash: refreshHash }, include: { session: { include: { account: true } } },
      });
      const now = new Date();
      if (!tokenRecord || tokenRecord.consumedAt || tokenRecord.session.revokedAt
          || tokenRecord.session.refreshExpiresAt.getTime() - now.getTime() < 1000
          || !canAuthenticate(tokenRecord.session.account)) {
        throw invalidRefresh();
      }
      const tokens = await sessionTokens(tokenRecord.session.accountId, tokenRecord.sessionId, tokenRecord.session.refreshExpiresAt, now);
      await tx.authRefreshToken.update({ where: { tokenHash: refreshHash }, data: { consumedAt: now } });
      await tx.authSession.update({
        where: { id: tokenRecord.sessionId },
        data: { ...tokens.hashes, refreshTokens: { create: { tokenHash: tokens.refreshHash } } },
      });
      return tokens.body;
    });
  }

  async function logout(token: string) {
    if (!tokenPattern.test(token)) return;
    const tokenHash = digestToken(token);
    const savedToken = await db.authRefreshToken.findUnique({ where: { tokenHash }, include: { session: true } });
    if (!savedToken) return;
    // A refresh racing logout cannot escape revocation, even if it just rotated.
    await db.$transaction(async (tx) => {
      await lockAccount(tx, savedToken.session.accountId);
      const now = new Date();
      await tx.authSession.updateMany({
        where: { id: savedToken.sessionId, revokedAt: null, refreshExpiresAt: { gt: now } },
        data: { revokedAt: now },
      });
    });
  }

  async function authenticate(token: string) {
    const claims = await accessTokens.verify(token);
    const session = claims && await db.authSession.findUnique({
      where: { accessHash: digestToken(token) },
      include: { account: { include: roleDetails } },
    });
    if (!claims || !session || session.id !== claims.sessionId || session.accountId !== claims.accountId
        || session.revokedAt || session.accessExpiresAt <= new Date() || !canAuthenticate(session.account)) {
      throw new HttpError(401, "UNAUTHENTICATED", "A valid access token is required.");
    }
    const account = session.account;
    return {
      profile: accountData(account, account.roles.map(({ role }) => role.code).filter(isPublicRole).sort()),
      isAdministrator: account.administrator !== null,
      permissions: new Set(account.roles.flatMap(({ role }) => role.permissions.map(({ permissionCode }) => permissionCode))),
    };
  }

  function requestChallenge(email: string, purpose: ChallengePurpose) {
    deliver(purpose, async () => {
      const match = await db.account.findUnique({ where: { emailNormalized: email } });
      if (!match) return;
      return db.$transaction(async (tx) => {
        await lockAccount(tx, match.id);
        const account = await tx.account.findUnique({ where: { id: match.id } });
        if (!account || account.emailNormalized !== email) return;
        const eligible = purpose === "PASSWORD_RESET" ? canAuthenticate(account)
          : account.emailVerifiedAt === null && ["pending_verification", "active"].includes(account.statusCode);
        if (eligible) return createChallenge(tx, account, purpose);
      });
    });
  }

  async function resolveChallenge(token: string, purpose: ChallengePurpose, password?: string) {
    if (!tokenPattern.test(token)) throw invalidChallenge(purpose);
    const tokenHash = digestToken(token);
    const match = await db.authChallenge.findUnique({ where: { tokenHash } });
    if (!match || match.purpose !== purpose || match.consumedAt || match.expiresAt <= new Date()) {
      throw invalidChallenge(purpose);
    }
    const passwordHash = password === undefined ? undefined : await hashPassword(password);
    await db.$transaction(async (tx) => {
      await lockAccount(tx, match.accountId);
      const challenge = await tx.authChallenge.findUnique({ where: { id: match.id }, include: { account: true } });
      const now = new Date();
      if (!challenge || challenge.consumedAt || challenge.expiresAt <= now
          || challenge.account.emailNormalized !== challenge.emailNormalized) throw invalidChallenge(purpose);
      const { account } = challenge;
      if (purpose === "PASSWORD_RESET") {
        if (!passwordHash || !canAuthenticate(account)) throw invalidChallenge(purpose);
        await tx.account.update({ where: { id: account.id }, data: { passwordHash } });
        await tx.authSession.updateMany({
          where: { accountId: account.id, revokedAt: null }, data: { revokedAt: now },
        });
      } else {
        if (account.emailVerifiedAt || !["pending_verification", "active"].includes(account.statusCode)) {
          throw invalidChallenge(purpose);
        }
        if (!passwordHash) throw invalidChallenge(purpose);
        await tx.account.update({
          where: { id: account.id },
          data: {
            emailVerifiedAt: now, statusCode: "active", credentialSetupRequired: false,
            passwordHash,
          },
        });
        await tx.authSession.updateMany({ where: { accountId: account.id, revokedAt: null }, data: { revokedAt: now } });
      }
      await tx.authChallenge.updateMany({
        where: { accountId: account.id, purpose, consumedAt: null }, data: { consumedAt: now },
      });
    });
  }

  return { register, login, refresh, logout, authenticate, requestChallenge, resolveChallenge };
}

export type AuthService = ReturnType<typeof createAuthService>;
