import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { decodeJwt, decodeProtectedHeader } from "jose";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/database/client.js";
import type { AuthEmail } from "../src/modules/auth/email.js";
import { createAuthService } from "../src/modules/auth/service.js";
import { digestToken } from "../src/modules/auth/credentials.js";
import { createAccessTokens, readAccessTokenKey } from "../src/modules/auth/access-tokens.js";
import type { Logger } from "../src/middleware/logging.js";

const testUrl = process.env.AUTH_TEST_DATABASE_URL;
const base = "/api/v1/auth";
const password = "parcel-courier-passphrase-2026";
let database: ReturnType<typeof createDatabase>;
let app: ReturnType<typeof createApp>;
let service: ReturnType<typeof createAuthService>;
let sent: AuthEmail[];
let log: Mock<Logger>;

const nextEmail = () => `${randomUUID()}@example.test`;
const credentials = (email = nextEmail()) => ({ name: "EpaDash test user", email, password });
const bearer = (accessToken: string) => `Bearer ${accessToken}`;

async function messageFor(to: string, purpose: AuthEmail["purpose"]) {
  return vi.waitFor(() => {
    const message = sent.find((item) => item.to === to && item.purpose === purpose);
    if (!message) throw new Error("Expected a captured auth email.");
    return message;
  });
}

async function verify(email: string) {
  const message = await messageFor(email, "EMAIL_VERIFICATION");
  expect(message.setPassword).toBe(true);
  await request(app).post(base + "/verify-email").send({
    verificationToken: message.token, password,
  }).expect(204);
  return message;
}

async function activeCustomer() {
  const input = credentials();
  const registration = await request(app).post(base + "/register").send(input).expect(201);
  await verify(input.email);
  return { ...input, id: registration.body.data.accountId as string };
}

async function login(email: string, secret = password) {
  const response = await request(app).post(base + "/login").send({ email, password: secret }).expect(200);
  expect(response.get("Cache-Control")).toBe("no-store");
  return response.body.data as { accessToken: string; refreshToken: string; expiresInSeconds: number };
}

describe.skipIf(!testUrl)("PostgreSQL authentication and onboarding", () => {
  beforeAll(async () => {
    if (!testUrl || !/^\/epadash_auth_test_[a-z0-9_]+$/.test(new URL(testUrl).pathname)) {
      throw new Error("Authentication tests must use a disposable epadash_auth_test_* database.");
    }
    database = createDatabase(testUrl, 10, 3000);
    await database.check();
  });
  beforeEach(() => {
    sent = [];
    log = vi.fn<Logger>();
    service = createAuthService(database.client, async (email) => { sent.push(email); }, log, randomBytes(32));
    app = createApp(database.check, log, service);
  });
  afterAll(async () => { await database?.disconnect(); });

  it("issues a signed access token bound to the persistent account and session", async () => {
    const user = await activeCustomer();
    const session = await login(user.email);
    const stored = await database.client.authSession.findUniqueOrThrow({
      where: { accessHash: digestToken(session.accessToken) },
    });
    expect(decodeProtectedHeader(session.accessToken)).toEqual({ alg: "HS256", typ: "at+jwt" });
    const claims = decodeJwt(session.accessToken);
    expect(claims).toMatchObject({
      sub: user.id, sid: stored.id, iss: "epadash-auth", aud: "epadash-api",
      exp: stored.accessExpiresAt.getTime() / 1000,
    });
    expect(claims.exp! - claims.iat!).toBe(session.expiresInSeconds);
    await expect(createAccessTokens(randomBytes(32)).verify(session.accessToken)).resolves.toBeUndefined();
    expect(() => readAccessTokenKey({}, true)).toThrow("AUTH_ACCESS_TOKEN_SECRET");
    await request(app).get(base + "/me").set("Authorization", bearer(session.accessToken)).expect(200);
    await request(app).get(base + "/me").set("Authorization", bearer(session.refreshToken)).expect(401);
  });

  it("requires a fresh password for a legacy unverified account", async () => {
    const user = credentials();
    const registration = await request(app).post(base + "/register").send(user).expect(201);
    const email = await messageFor(user.email, "EMAIL_VERIFICATION");
    await database.client.account.update({
      where: { id: registration.body.data.accountId }, data: { credentialSetupRequired: false },
    });
    await request(app).post(base + "/verify-email").send({ verificationToken: email.token }).expect(400);
    await request(app).post(base + "/verify-email").send({ verificationToken: email.token, password }).expect(204);
    await login(user.email);
  });

  it("registers a customer, hashes the password, and activates only after verified email", async () => {
    const input = credentials();
    const response = await request(app).post(base + "/register")
      .send({ ...input, email: `  ${input.email.toUpperCase()}  ` }).expect(201);
    expect(response.body.data).toMatchObject({ email: input.email, roles: ["customer"] });
    expect(response.text).not.toContain(password);
    const account = await database.client.account.findUniqueOrThrow({
      where: { id: response.body.data.accountId }, include: { customer: true },
    });
    expect(account.customer).not.toBeNull();
    expect(account.passwordHash).toMatch(/^scrypt-v1:/);
    expect(account.passwordHash).not.toBe(password);
    expect(account.statusCode).toBe("pending_verification");
    await request(app).post(base + "/login").send({ email: input.email, password }).expect(401);
    const { token } = await messageFor(input.email, "EMAIL_VERIFICATION");
    const stored = await database.client.authChallenge.findUniqueOrThrow({ where: { tokenHash: digestToken(token) } });
    expect(stored.tokenHash).not.toBe(token);
    await request(app).post(base + "/verify-email").send({ verificationToken: token }).expect(400);
    await verify(input.email);
    await request(app).post(base + "/verify-email").send({ verificationToken: token }).expect(400);
    const session = await login(input.email);
    const profile = await request(app).get(base + "/me").set("Authorization", bearer(session.accessToken)).expect(200);
    expect(profile.body.data).toEqual(response.body.data);
  });

  it("lets the mailbox owner claim an unsolicited registration without activating the original caller's password", async () => {
    const email = nextEmail();
    const suppliedPassword = "original-caller-passphrase-2026";
    await request(app).post(base + "/register").send({ email, name: "Pending customer", password: suppliedPassword }).expect(201);
    const initial = await messageFor(email, "EMAIL_VERIFICATION");
    await request(app).post(base + "/verify-email").send({ verificationToken: initial.token }).expect(400);
    await request(app).post(base + "/resend-verification").send({ email }).expect(202);
    const requested = await vi.waitFor(() => {
      const message = sent.find((item) => item.to === email && item.token !== initial.token);
      if (!message) throw new Error("Expected another verification message.");
      return message;
    });
    await request(app).post(base + "/verify-email").send({ verificationToken: requested.token, password }).expect(204);
    await request(app).post(base + "/verify-email").send({ verificationToken: initial.token, password: suppliedPassword }).expect(400);
    await request(app).post(base + "/login").send({ email, password: suppliedPassword }).expect(401);
    await login(email);
  });

  it("rejects forged roles, incomplete signup and duplicate normalised emails", async () => {
    const input = credentials();
    await request(app).post(base + "/register").send({ ...input, role: "admin" }).expect(400);
    await request(app).post(base + "/register").send({ ...input, password: "short" }).expect(400);
    await request(app).post(base + "/register").send(input).expect(201);
    const res = await request(app).post(base + "/register").send({ ...input, email: input.email.toUpperCase() }).expect(409);
    expect(res.body.code).toBe("REGISTRATION_CONFLICT");
    expect(await database.client.account.count({ where: { emailNormalized: input.email } })).toBe(1);
  });

  it("authorises rider and business invitations with current staff permission and lets recipients choose passwords", async () => {
    await request(app).post(base + "/register/rider").send({ email: nextEmail(), name: "Rider" }).expect(401);
    const customer = await activeCustomer();
    const customerToken = (await login(customer.email)).accessToken;
    await request(app).post(base + "/register/business").set("Authorization", bearer(customerToken))
      .send({ email: nextEmail(), name: "Representative", companyName: "EpaDash Clinic" }).expect(403);

    const unscopedEmail = nextEmail();
    await service.register({ role: "admin", name: "Unscoped admin", email: unscopedEmail });
    await verify(unscopedEmail);
    const limitedToken = (await login(unscopedEmail)).accessToken;
    await request(app).post(base + "/register/rider").set("Authorization", bearer(limitedToken))
      .send({ email: nextEmail(), name: "Rider", reason: "Rider onboarding" }).expect(403);

    const adminEmail = nextEmail();
    const admin = await service.register({ role: "admin", name: "Scoped admin", email: adminEmail, canProvision: true });
    await verify(adminEmail);
    const staffToken = (await login(adminEmail)).accessToken;

    const riderEmail = nextEmail();
    const businessEmail = nextEmail();
    const rider = await request(app).post(base + "/register/rider").set("Authorization", bearer(staffToken))
      .send({ email: riderEmail, name: "Rider", reason: "Rider onboarding" }).expect(201);
    const business = await request(app).post(base + "/register/business").set("Authorization", bearer(staffToken))
      .send({ email: businessEmail, name: "Representative", companyName: "EpaDash Clinic", reason: "Business enrollment" }).expect(201);
    const riderProof = await messageFor(riderEmail, "EMAIL_VERIFICATION");
    await request(app).post(base + "/verify-email").send({ verificationToken: riderProof.token }).expect(400);
    await verify(riderEmail);
    await verify(businessEmail);
    await login(riderEmail);
    const inviteeToken = (await login(businessEmail)).accessToken;
    expect(business.body.data.roles).toEqual([]);
    const invitee = await request(app).get(base + "/me").set("Authorization", bearer(inviteeToken)).expect(200);
    expect(invitee.body.data.roles).toEqual([]);
    expect(await database.client.rider.count({ where: { accountId: rider.body.data.accountId } })).toBe(1);
    expect(await database.client.businessClient.count({
      where: { designatedAccountId: business.body.data.accountId },
    })).toBe(0);
    expect(await database.client.accountRole.count({ where: { accountId: business.body.data.accountId } })).toBe(0);
    expect(await database.client.authBusinessInvitation.findUniqueOrThrow({
      where: { accountId: business.body.data.accountId },
    })).toMatchObject({ companyName: "EpaDash Clinic", contactEmail: businessEmail });
    const events = await database.client.authProvisioningEvent.findMany({ where: { actorId: admin.accountId } });
    expect(events).toHaveLength(2);
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ targetId: rider.body.data.accountId, roleCode: "rider", decision: "invited", reason: "Rider onboarding" }),
      expect.objectContaining({ targetId: business.body.data.accountId, roleCode: "business", decision: "invited", reason: "Business enrollment" }),
    ]));
  }, 10_000);

  it("removes provisioning access from an existing session after its grant is revoked", async () => {
    const email = nextEmail();
    const admin = await service.register({ role: "admin", name: "Scoped admin", email, canProvision: true });
    await verify(email);
    const { accessToken } = await login(email);
    const internalRole = await database.client.role.create({ data: { code: `internal-${randomUUID()}` } });
    await database.client.accountRole.create({ data: { accountId: admin.accountId, roleId: internalRole.id } });
    const profile = await request(app).get(base + "/me").set("Authorization", bearer(accessToken)).expect(200);
    expect(profile.body.data.roles).toEqual(["admin"]);
    await request(app).post(base + "/register/rider").set("Authorization", bearer(accessToken))
      .send({ name: "First rider", email: nextEmail(), reason: "Rider enrollment" }).expect(201);

    const grant = await database.client.role.findUniqueOrThrow({ where: { code: "account_provisioner" } });
    await database.client.accountRole.delete({ where: { accountId_roleId: { accountId: admin.accountId, roleId: grant.id } } });
    const deniedEmail = nextEmail();
    await request(app).post(base + "/register/rider").set("Authorization", bearer(accessToken))
      .send({ name: "Second rider", email: deniedEmail, reason: "Rider enrollment" }).expect(403);
    expect(await database.client.account.count({ where: { emailNormalized: deniedEmail } })).toBe(0);
    await request(app).get(base + "/me").set("Authorization", bearer(accessToken)).expect(200);
  });

  it("rotates a refresh token once and allows a previously rotated token to log the session out", async () => {
    const user = await activeCustomer();
    const original = await login(user.email);
    const results = await Promise.all([1, 2].map(() => request(app).post(base + "/refresh")
      .send({ refreshToken: original.refreshToken })));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 401]);
    const rotated = results.find(({ status }) => status === 200)!.body.data;
    expect(rotated.accessToken).not.toBe(original.accessToken);
    expect(rotated.refreshToken).not.toBe(original.refreshToken);
    const stored = await database.client.authSession.findUniqueOrThrow({ where: { accessHash: digestToken(rotated.accessToken) } });
    expect(stored.accessHash).not.toBe(rotated.accessToken);
    await request(app).get(base + "/me").set("Authorization", bearer(original.accessToken)).expect(401);
    await request(app).get(base + "/me").set("Authorization", bearer(rotated.accessToken)).expect(200);
    await request(app).post(base + "/logout").send({ refreshToken: original.refreshToken }).expect(204);
    await request(app).get(base + "/me").set("Authorization", bearer(rotated.accessToken)).expect(401);
    await request(app).post(base + "/refresh").send({ refreshToken: rotated.refreshToken }).expect(401);
    await request(app).post(base + "/logout").send({ refreshToken: original.refreshToken }).expect(204);
  });

  it("revokes the session whether logout or refresh wins their race", async () => {
    const user = await activeCustomer();
    const original = await login(user.email);
    const [refresh, logout] = await Promise.all([
      request(app).post(base + "/refresh").send({ refreshToken: original.refreshToken }),
      request(app).post(base + "/logout").send({ refreshToken: original.refreshToken }),
    ]);
    expect(logout.status).toBe(204);
    expect([200, 401]).toContain(refresh.status);
    const possibleTokens = refresh.status === 200 ? [original, refresh.body.data] : [original];
    for (const tokens of possibleTokens) {
      await request(app).get(base + "/me").set("Authorization", bearer(tokens.accessToken)).expect(401);
      await request(app).post(base + "/refresh").send({ refreshToken: tokens.refreshToken }).expect(401);
    }
  });

  it("uses the published error semantics for unusable opaque tokens", async () => {
    const unusable = "legacy-opaque-token".repeat(10);
    const refresh = await request(app).post(base + "/refresh").send({ refreshToken: unusable }).expect(401);
    expect(refresh.body.code).toBe("INVALID_REFRESH_TOKEN");
    const reset = await request(app).post(base + "/reset-password").send({ resetToken: unusable, password }).expect(400);
    expect(reset.body.code).toBe("INVALID_RESET_REQUEST");
    await request(app).post(base + "/logout").send({ refreshToken: unusable }).expect(204);
  });

  it.each(["inactive", "suspended"])("rejects login and existing tokens after an account becomes %s", async (statusCode) => {
    const user = await activeCustomer();
    const session = await login(user.email);
    await database.client.account.update({ where: { id: user.id }, data: { statusCode } });
    for (const email of [user.email, nextEmail()]) {
      const res = await request(app).post(base + "/login").send({ email, password }).expect(401);
      expect(res.body).toMatchObject({ code: "INVALID_CREDENTIALS", message: "Email or password could not be verified." });
    }
    await request(app).get(base + "/me").set("Authorization", bearer(session.accessToken)).expect(401);
    await request(app).post(base + "/refresh").send({ refreshToken: session.refreshToken }).expect(401);
  });

  it("rejects invalid credentials and expired access and refresh tokens", async () => {
    const user = await activeCustomer();
    await request(app).post(base + "/login").send({ email: user.email, password: "wrong-password" }).expect(401);
    const session = await login(user.email);
    await database.client.authSession.update({
      where: { accessHash: digestToken(session.accessToken) },
      data: { createdAt: new Date(Date.now() - 60_000), accessExpiresAt: new Date(Date.now() - 2000),
        refreshExpiresAt: new Date(Date.now() - 1000) },
    });
    await request(app).get(base + "/me").set("Authorization", bearer(session.accessToken)).expect(401);
    await request(app).post(base + "/refresh").send({ refreshToken: session.refreshToken }).expect(401);
  });

  it("handles password recovery without disclosing membership and resets only once", async () => {
    const user = await activeCustomer();
    const old = await login(user.email);
    const unknown = await request(app).post(base + "/forgot-password").send({ email: nextEmail() }).expect(202);
    const known = await request(app).post(base + "/forgot-password").send({ email: user.email }).expect(202);
    expect(known.text).toBe(unknown.text);
    const { token } = await messageFor(user.email, "PASSWORD_RESET");
    await request(app).post(base + "/verify-email").send({ verificationToken: token }).expect(400);
    const replacement = "replacement-passphrase-2026";
    const requests = await Promise.all([1, 2].map(() => request(app).post(base + "/reset-password")
      .send({ resetToken: token, password: replacement })));
    expect(requests.map(({ status }) => status).sort()).toEqual([204, 400]);
    await request(app).get(base + "/me").set("Authorization", bearer(old.accessToken)).expect(401);
    await request(app).post(base + "/refresh").send({ refreshToken: old.refreshToken }).expect(401);
    await request(app).post(base + "/login").send({ email: user.email, password }).expect(401);
    await login(user.email, replacement);
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
  });

  it("rejects expired challenges and issues a replacement for a pending account", async () => {
    const user = credentials();
    await request(app).post(base + "/register").send(user).expect(201);
    const first = await messageFor(user.email, "EMAIL_VERIFICATION");
    await database.client.authChallenge.update({
      where: { tokenHash: digestToken(first.token) },
      data: { createdAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() - 1000) },
    });
    await request(app).post(base + "/verify-email").send({ verificationToken: first.token }).expect(400);
    await request(app).post(base + "/resend-verification").send({ email: user.email }).expect(202);
    const second = await vi.waitFor(() => {
      const message = sent.find((item) => item.to === user.email && item.token !== first.token);
      if (!message) throw new Error("Replacement verification message missing.");
      return message;
    });
    await request(app).post(base + "/verify-email").send({ verificationToken: second.token, password }).expect(204);
    await login(user.email);
  });

  it("rate limits repeated challenge requests with the normal error format", async () => {
    const email = nextEmail();
    for (let count = 0; count < 5; count++) {
      await request(app).post(base + "/forgot-password").send({ email }).expect(202);
    }
    const response = await request(app).post(base + "/forgot-password").send({ email: email.toUpperCase() }).expect(429);
    expect(response.body).toMatchObject({ code: "RATE_LIMITED", requestId: response.get("X-Request-Id") });
    expect(response.get("Retry-After")).toBeDefined();
    await request(app).post(base + "/forgot-password").send({ email: nextEmail() }).expect(202);
  });

  it("limits login attempts for one normalized account", async () => {
    const email = nextEmail();
    for (let count = 0; count < 8; count++) {
      await request(app).post(base + "/login").send({ email, password }).expect(401);
    }
    await request(app).post(base + "/login").send({ email: email.toUpperCase(), password }).expect(429);
    await request(app).post(base + "/login").send({ email: nextEmail(), password }).expect(401);
  });

  it("keeps logout available after refresh is throttled", async () => {
    const user = await activeCustomer();
    const original = await login(user.email);
    for (let count = 0; count < 60; count++) {
      await request(app).post(base + "/refresh").send({ refreshToken: "invalid" }).expect(401);
    }
    await request(app).post(base + "/refresh").send({ refreshToken: original.refreshToken }).expect(429);
    await request(app).post(base + "/logout").send({ refreshToken: original.refreshToken }).expect(204);
    await request(app).get(base + "/me").set("Authorization", bearer(original.accessToken)).expect(401);
  });
});
