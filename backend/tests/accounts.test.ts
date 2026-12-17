import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/database/client.js";
import { createAccountService } from "../src/modules/accounts/service.js";
import { hashPassword } from "../src/modules/auth/credentials.js";
import type { AuthEmail } from "../src/modules/auth/email.js";
import { createAuthService } from "../src/modules/auth/service.js";

const url = process.env.AUTH_TEST_DATABASE_URL;
const password = "account-test-passphrase-2026";
const email = () => `${randomUUID()}@example.test`;
const bearer = (token: string) => `Bearer ${token}`;
const api = "/api/v1";
let database: ReturnType<typeof createDatabase>;
let app: ReturnType<typeof createApp>;
let hash: string;
const sent: AuthEmail[] = [];

function barrier() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

async function fixture(role: "customer" | "rider" | "admin" | "business", grants: string[] = []) {
  return database.client.account.create({
    data: {
      emailNormalized: email(), displayName: "Test account", passwordHash: hash, statusCode: "active", emailVerifiedAt: new Date(),
      roles: { create: [role, ...grants].map((code) => ({ role: { connect: { code } } })) },
      ...(role === "customer" && { customer: { create: {} } }),
      ...(role === "rider" && { rider: { create: {} } }),
      ...(role === "admin" && { administrator: { create: {} } }),
    }, include: { customer: true, rider: true, administrator: true },
  });
}

async function signIn(address: string) {
  const res = await request(app).post(api + "/auth/login").send({ email: address, password }).expect(200);
  return res.body.data as { accessToken: string; refreshToken: string };
}

describe.skipIf(!url)("RBAC and account management on PostgreSQL", () => {
  beforeAll(async () => {
    if (!url || !/^\/epadash_auth_test_[a-z0-9_]+$/.test(new URL(url).pathname)) {
      throw new Error("Use a migrated disposable epadash_auth_test_* database.");
    }
    database = createDatabase(url, 10, 3000);
    hash = await hashPassword(password);
  });
  beforeEach(() => {
    sent.length = 0;
    const logger = vi.fn();
    const auth = createAuthService(database.client, async (mail) => { sent.push(mail); }, logger, randomBytes(32));
    app = createApp(database.check, logger, auth, createAccountService(database.client));
  });
  afterAll(async () => { await database?.disconnect(); });

  it("restricts profile reads and allows only the caller's supported customer fields", async () => {
    const customer = await fixture("customer");
    const other = await fixture("customer");
    const token = bearer((await signIn(customer.emailNormalized)).accessToken);
    await request(app).get(api + "/customers/me").expect(401);
    await request(app).get(api + "/riders/me").set("Authorization", token).expect(403);
    await request(app).patch(api + "/customers/me").set("Authorization", token)
      .send({ accountId: other.id, name: "Different person" }).expect(400);
    const profile = await request(app).patch(api + "/customers/me").set("Authorization", token)
      .send({ name: "New name", phone: "+233241234567" }).expect(200);
    expect(profile.body.data).toEqual({ customerId: customer.customer!.id, name: "New name",
      email: customer.emailNormalized, phone: "+233241234567" });
    expect((await request(app).get(api + "/customers/me").set("Authorization", token).expect(200)).body).toEqual(profile.body);
    expect((await database.client.account.findUniqueOrThrow({ where: { id: other.id } })).displayName).toBe("Test account");
    expect(await database.client.accountAuditEvent.count({ where: { actorId: customer.id, action: "profile.updated" } })).toBe(1);
  });

  it("authorises business reads and writes by current designation and conceals other businesses", async () => {
    const first = await fixture("business");
    const second = await fixture("business");
    const entry = await database.client.businessClient.create({ data: {
      name: "Courier client", contactEmail: first.emailNormalized, designatedAccountId: first.id, statusCode: "active",
    } });
    const another = await database.client.businessClient.create({ data: {
      name: "Another client", contactEmail: second.emailNormalized, designatedAccountId: second.id, statusCode: "active",
    } });
    const token = bearer((await signIn(first.emailNormalized)).accessToken);
    const path = api + "/businesses/" + entry.id;
    await request(app).get(path).set("Authorization", token).expect(200);
    await request(app).get(api + "/businesses/" + another.id).set("Authorization", token).expect(404);
    await request(app).patch(api + "/businesses/" + another.id).set("Authorization", token).send({ name: "Wrong client" }).expect(404);
    await request(app).patch(path).set("Authorization", token).send({ designatedAccountId: second.id }).expect(400);
    await request(app).patch(path).set("Authorization", token).send({ name: "Updated client" }).expect(200);
    await database.client.businessClient.update({ where: { id: entry.id }, data: { designatedAccountId: second.id } });
    await request(app).get(path).set("Authorization", token).expect(404);
    await request(app).patch(path).set("Authorization", token).send({ name: "Stale writer" }).expect(404);
  });

  it("requires each staff grant, paginates public fields, and enforces grant revocation in the same session", async () => {
    const staff = await fixture("admin", ["account_reader"]);
    const unscoped = await fixture("admin");
    const target = await fixture("customer");
    const token = bearer((await signIn(staff.emailNormalized)).accessToken);
    const otherToken = bearer((await signIn(unscoped.emailNormalized)).accessToken);
    await request(app).get(api + "/admin/accounts").set("Authorization", otherToken).expect(403);
    const list = await request(app).get(api + "/admin/accounts?limit=1").set("Authorization", token).expect(200);
    expect(Object.keys(list.body.data.items[0]).sort()).toEqual(["accountId", "email", "name", "roles"]);
    const next = await request(app).get(api + "/admin/accounts?limit=1&cursor=" + list.body.data.page.nextCursor)
      .set("Authorization", token).expect(200);
    expect(next.body.data.items[0].accountId).not.toBe(list.body.data.items[0].accountId);
    await request(app).put(api + "/admin/accounts/" + target.id + "/status").set("Authorization", token)
      .send({ status: "inactive", reason: "Unscoped" }).expect(403);
    await request(app).get(api + "/admin/business-invitations").set("Authorization", token).expect(403);
    const grant = await database.client.role.findUniqueOrThrow({ where: { code: "account_reader" } });
    await database.client.accountRole.delete({ where: { accountId_roleId: { accountId: staff.id, roleId: grant.id } } });
    await request(app).get(api + "/admin/accounts").set("Authorization", token).expect(403);
  });

  it.each(["inactive", "suspended"] as const)("revokes sessions on %s and requires a fresh login after reactivation", async (status) => {
    const manager = await fixture("admin", ["account_status_manager"]);
    const customer = await fixture("customer");
    const staffToken = bearer((await signIn(manager.emailNormalized)).accessToken);
    const session = await signIn(customer.emailNormalized);
    const path = api + "/admin/accounts/" + customer.id + "/status";
    const change = await request(app).put(path).set("Authorization", staffToken).send({ status, reason: "Access review" }).expect(200);
    expect(change.body.data).toEqual({ accountId: customer.id, status });
    expect(await database.client.accountAuditEvent.findFirstOrThrow({ where: { targetId: customer.id, action: "status.changed" } }))
      .toMatchObject({ actorId: manager.id, decision: status, reason: "Access review", requestId: change.headers["x-request-id"] });
    await request(app).get(api + "/customers/me").set("Authorization", bearer(session.accessToken)).expect(401);
    await request(app).post(api + "/auth/login").send({ email: customer.emailNormalized, password }).expect(401);
    await request(app).post(api + "/auth/refresh").send({ refreshToken: session.refreshToken }).expect(401);
    await request(app).put(path).set("Authorization", staffToken).send({ status: "active", reason: "Review complete" }).expect(200);
    await request(app).get(api + "/customers/me").set("Authorization", bearer(session.accessToken)).expect(401);
    await signIn(customer.emailNormalized);
  });

  it("rechecks the status grant after a concurrent revocation commits", async () => {
    const manager = await fixture("admin", ["account_status_manager"]);
    const customer = await fixture("customer");
    const token = bearer((await signIn(manager.emailNormalized)).accessToken);
    const grant = await database.client.role.findUniqueOrThrow({ where: { code: "account_status_manager" } });
    const revoked = barrier();
    const commit = barrier();
    const transaction = database.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "account" WHERE "id" = ${manager.id}::uuid FOR UPDATE`;
      await tx.accountRole.delete({ where: { accountId_roleId: { accountId: manager.id, roleId: grant.id } } });
      revoked.release();
      await commit.promise;
    }, { timeout: 8000 });
    let response: Promise<request.Response> | undefined;
    try {
      await Promise.race([revoked.promise, transaction]);
      response = request(app).put(api + "/admin/accounts/" + customer.id + "/status").set("Authorization", token)
        .send({ status: "inactive", reason: "Concurrent request" }).then((result) => result);
      await vi.waitFor(async () => {
        const [row] = await database.client.$queryRaw<{ waiting: boolean }[]>`SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
          AND wait_event_type = 'Lock' AND query LIKE '%ORDER BY "id" FOR UPDATE%'
        ) AS waiting`;
        expect(row.waiting).toBe(true);
      }, { timeout: 3000 });
    } finally {
      commit.release();
      await transaction;
    }
    expect((await response!).status).toBe(403);
    expect((await database.client.account.findUniqueOrThrow({ where: { id: customer.id } })).statusCode).toBe("active");
  }, 12000);

  it("allows rider availability and appends audited, retry-safe verification decisions independently", async () => {
    const rider = await fixture("rider");
    const otherRider = await fixture("rider");
    const staff = await fixture("admin", ["rider_verifier"]);
    const riderToken = bearer((await signIn(rider.emailNormalized)).accessToken);
    const staffToken = bearer((await signIn(staff.emailNormalized)).accessToken);
    const path = api + "/admin/riders/" + rider.rider!.id + "/verification";
    await request(app).put(path).set("Authorization", riderToken).send({ verified: true }).expect(403);
    await request(app).put(api + "/riders/me/availability").set("Authorization", riderToken).send({ available: true }).expect(200);
    const decision = { verified: true, reason: "Identity reviewed" };
    await request(app).put(path).set("Authorization", staffToken).send(decision).expect(200);
    await request(app).put(path).set("Authorization", staffToken).send(decision).expect(200);
    await request(app).put(path).set("Authorization", staffToken).send({ verified: false }).expect(200);
    const result = await request(app).get(api + "/riders/me").set("Authorization", riderToken).expect(200);
    expect(result.body.data).toMatchObject({ available: true, verificationStatus: "rejected" });
    expect(await database.client.riderVerification.count({ where: { riderId: rider.rider!.id } })).toBe(2);
    expect(await database.client.riderVerification.count({ where: { riderId: otherRider.rider!.id } })).toBe(0);
    expect(await database.client.accountAuditEvent.count({ where: { actorId: staff.id, action: "verification.decided" } })).toBe(2);
  });

  it("reviews a real invitation and designates the account only after verified contact and approval", async () => {
    const inviter = await fixture("admin", ["account_provisioner"]);
    const reviewer = await fixture("admin", ["business_verifier"]);
    const reviewerToken = bearer((await signIn(reviewer.emailNormalized)).accessToken);
    const inviterToken = bearer((await signIn(inviter.emailNormalized)).accessToken);
    const address = email();
    const invite = await request(app).post(api + "/auth/register/business").set("Authorization", inviterToken)
      .send({ name: "Representative", email: address, companyName: "Courier business", contactEmail: "company@example.test", reason: "Onboarding" }).expect(201);
    const accountId = invite.body.data.accountId as string;
    const path = api + "/admin/business-invitations/" + accountId + "/verification";
    const approval = { verified: true, reason: "Company evidence checked" };
    await request(app).put(path).set("Authorization", inviterToken).send(approval).expect(403);
    await request(app).put(path).set("Authorization", reviewerToken).send(approval).expect(409);
    const verification = await vi.waitFor(() => {
      const message = sent.find(({ to }) => to === address);
      if (!message) throw new Error("No invitation sent");
      return message;
    });
    await request(app).post(api + "/auth/verify-email").send({ verificationToken: verification.token, password }).expect(204);
    const inviteeToken = bearer((await signIn(address)).accessToken);
    let cursor: string | undefined;
    let listed: unknown;
    do {
      const queue = await request(app).get(api + "/admin/business-invitations").query(cursor ? { cursor } : {})
        .set("Authorization", reviewerToken).expect(200);
      listed = queue.body.data.items.find((item: { accountId: string }) => item.accountId === accountId);
      cursor = queue.body.data.page.nextCursor;
    } while (!listed && cursor);
    expect(listed).toMatchObject({ accountId, contactEmail: "company@example.test", accountEmailVerified: true, verificationStatus: "pending" });
    expect(await database.client.businessClient.count({ where: { designatedAccountId: accountId } })).toBe(0);
    const decisions = await Promise.all([1, 2].map(() =>
      request(app).put(path).set("Authorization", reviewerToken).send(approval)));
    for (const item of decisions) expect(item.status).toBe(200);
    const businessId = decisions[0].body.data.businessId as string;
    expect(decisions[1].body.data.businessId).toBe(businessId);
    expect(await database.client.businessClient.count({ where: { designatedAccountId: accountId } })).toBe(1);
    expect(await database.client.accountAuditEvent.count({ where: { targetId: accountId, action: "verification.decided" } })).toBe(1);
    await request(app).get(api + "/businesses/" + businessId).set("Authorization", inviteeToken).expect(200);
    await request(app).put(path).set("Authorization", reviewerToken).send({ verified: false, reason: "Different outcome" }).expect(409);
  });

  it("allows business rejection without granting access and preserves immutable review evidence", async () => {
    const reviewer = await fixture("admin", ["business_verifier"]);
    const applicant = await fixture("customer");
    await database.client.authBusinessInvitation.create({ data: {
      accountId: applicant.id, companyName: "Test company", contactEmail: applicant.emailNormalized,
    } });
    const token = bearer((await signIn(reviewer.emailNormalized)).accessToken);
    const result = await request(app).put(api + "/admin/business-invitations/" + applicant.id + "/verification")
      .set("Authorization", token).send({ verified: false, reason: "Evidence incomplete" }).expect(200);
    expect(result.body.data.verificationStatus).toBe("rejected");
    expect(result.body.data.businessId).toBeUndefined();
    expect(await database.client.accountRole.count({ where: { accountId: applicant.id, role: { code: "business" } } })).toBe(0);
    await expect(database.client.businessVerification.update({ where: { accountId: applicant.id }, data: { reason: "Rewrite" } })).rejects.toThrow();
  });
});
