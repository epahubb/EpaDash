import { createHash, randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/database/client.js";
import { createAccountService } from "../src/modules/accounts/service.js";
import { hashPassword } from "../src/modules/auth/credentials.js";
import { createAuthService } from "../src/modules/auth/service.js";
import type { AuthEmail } from "../src/modules/auth/email.js";
import { createBusinessService, retryRolledBackTransaction } from "../src/modules/businesses/service.js";
import { Prisma } from "../src/generated/prisma/client.js";

const url = process.env.AUTH_TEST_DATABASE_URL;
const password = "business-test-passphrase-2026";
const api = "/api/v1";
const applications = `${api}/business-applications`;
const staff = `${api}/admin/business-applications`;
const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
const certificateBase64 = pdf.toString("base64");
let database: ReturnType<typeof createDatabase>;
let app: ReturnType<typeof createApp>;
let hash: string;
const sent: AuthEmail[] = [];

function registration(overrides = {}) {
  return {
    companyName: "Example Courier Business", registrationJurisdiction: "gh",
    registrationNumber: `CS-${randomUUID()}`, contactPerson: "Sample Representative",
    contactEmail: `${randomUUID()}@example.test`, contactPhone: "+233241234567",
    businessAddress: "Accra, Ghana", certificateBase64, ...overrides,
  };
}

async function fixture(roles: string[], options: { invited?: boolean; verified?: boolean } = {}) {
  const email = `${randomUUID()}@example.test`;
  return database.client.account.create({ data: {
    emailNormalized: email, displayName: "Business test account", passwordHash: hash,
    statusCode: "active", emailVerifiedAt: options.verified === false ? null : new Date(),
    roles: { create: roles.map((code) => ({ role: { connect: { code } } })) },
    ...(roles.includes("admin") && { administrator: { create: {} } }),
    ...(options.invited && { businessInvitation: { create: { companyName: "Invited company", contactEmail: email } } }),
  } });
}

async function signIn(email: string) {
  const response = await request(app).post(`${api}/auth/login`).send({ email, password }).expect(200);
  return `Bearer ${response.body.data.accessToken}`;
}

function submit(token: string, payload: ReturnType<typeof registration>, key = randomUUID()) {
  return request(app).post(applications).set("Authorization", token).set("Idempotency-Key", key).send(payload);
}

function decide(token: string, applicationId: string, verified: boolean, reason: string) {
  return request(app).put(`${staff}/${applicationId}/verification`).set("Authorization", token).send({ verified, reason });
}

it("retries only known rolled-back transactions and stops after three attempts", async () => {
  const rolledBack = new Prisma.PrismaClientKnownRequestError("Write conflict", { code: "P2034", clientVersion: "test" });
  const operation = vi.fn().mockRejectedValueOnce(rolledBack).mockResolvedValueOnce("committed");
  await expect(retryRolledBackTransaction(operation)).resolves.toBe("committed");
  expect(operation).toHaveBeenCalledTimes(2);
  const repeated = vi.fn().mockRejectedValue(rolledBack);
  await expect(retryRolledBackTransaction(repeated)).rejects.toBe(rolledBack);
  expect(repeated).toHaveBeenCalledTimes(3);
  const unknown = new Error("Unknown outcome");
  const unsafe = vi.fn().mockRejectedValue(unknown);
  await expect(retryRolledBackTransaction(unsafe)).rejects.toBe(unknown);
  expect(unsafe).toHaveBeenCalledTimes(1);
});

describe.skipIf(!url)("Business application management on PostgreSQL", () => {
  beforeAll(async () => {
    if (!url || !/^\/epadash_auth_test_[a-z0-9_]+$/.test(new URL(url).pathname)) {
      throw new Error("Use a migrated disposable epadash_auth_test_* database.");
    }
    database = createDatabase(url, 10, 3000);
    hash = await hashPassword(password);
  });
  beforeEach(() => {
    sent.length = 0;
    const log = vi.fn();
    const auth = createAuthService(database.client, async (mail) => { sent.push(mail); }, log, randomBytes(32));
    app = createApp(database.check, log, auth, createAccountService(database.client), createBusinessService(database.client));
  });

  it("completes the invitation and captured email verification flow and enforces live permissions and immutable evidence", async () => {
    const inviter = await fixture(["admin", "account_provisioner"]);
    const reviewer = await fixture(["admin", "business_verifier"]);
    const newOwner = await fixture(["business"]);
    const address = `${randomUUID()}@example.test`;
    const inviterToken = await signIn(inviter.emailNormalized);
    const invitationInput = { name: "Representative", email: address, companyName: "New company", reason: "Approved invitation" };
    for (const field of ["name", "companyName", "reason"] as const) {
      await request(app).post(`${api}/auth/register/business`).set("Authorization", inviterToken)
        .send({ ...invitationInput, [field]: "Invalid\u0000text" }).expect(400);
    }
    expect(await database.client.account.count({ where: { emailNormalized: address } })).toBe(0);
    const invitation = await request(app).post(`${api}/auth/register/business`).set("Authorization", inviterToken)
      .send(invitationInput).expect(201);
    const mail = await vi.waitFor(() => {
      const item = sent.find((message) => message.to === address);
      if (!item) throw new Error("Invitation email was not sent");
      return item;
    });
    await request(app).post(`${api}/auth/verify-email`).send({ verificationToken: mail.token, password }).expect(204);
    const token = await signIn(address);
    const staffToken = await signIn(reviewer.emailNormalized);
    const companyEmail = `company-${randomUUID()}@example.test`;
    const initial = await submit(token, registration({ contactEmail: companyEmail })).expect(201);
    const applicationId = initial.body.data.applicationId;
    let cursor: string | undefined;
    let listed: unknown;
    do {
      const queue = await request(app).get(staff).query({ limit: 100, ...(cursor && { cursor }) }).set("Authorization", staffToken).expect(200);
      listed = queue.body.data.items.find((item: { applicationId: string }) => item.applicationId === applicationId);
      cursor = queue.body.data.page.nextCursor;
    } while (!listed && cursor);
    expect(listed).toMatchObject({ applicationId, verificationStatus: "pending", contactEmail: companyEmail });
    await request(app).get(`${staff}/${applicationId}/certificate`).set("Authorization", staffToken).expect(200);
    const approved = await decide(staffToken, applicationId, true, "Certificate checked").expect(200);
    const businessId = approved.body.data.businessId;
    const event = await database.client.accountAuditEvent.findFirstOrThrow({ where: { targetId: applicationId, action: "verification.decided" } });
    expect(event).toMatchObject({ actorId: reviewer.id, decision: "approved", reason: "Certificate checked", requestId: approved.get("X-Request-Id") });
    await expect(database.client.businessApplication.update({ where: { id: applicationId }, data: { decisionReason: "Rewrite" } })).rejects.toThrow();
    const role = await database.client.role.findUniqueOrThrow({ where: { code: "business_verifier" } });
    await database.client.accountRole.delete({ where: { accountId_roleId: { accountId: reviewer.id, roleId: role.id } } });
    await request(app).get(`${staff}/${applicationId}/certificate`).set("Authorization", staffToken).expect(403);
    await decide(staffToken, applicationId, true, "Certificate checked").expect(403);
    expect(await database.client.businessClient.count({ where: { id: businessId, designatedAccountId: invitation.body.data.accountId } })).toBe(1);
    const profile = await request(app).get(`${api}/businesses/${businessId}/registration`).set("Authorization", token).expect(200);
    expect(profile.body.data.contactEmail).toBe(companyEmail);
    expect((await database.client.account.findUniqueOrThrow({ where: { id: invitation.body.data.accountId } })).emailNormalized).toBe(address);
    await database.client.businessClient.update({ where: { id: businessId }, data: { designatedAccountId: newOwner.id } });
    await request(app).get(`${api}/businesses/${businessId}/registration`).set("Authorization", token).expect(404);
    await request(app).patch(`${api}/businesses/${businessId}/registration`).set("Authorization", token).send({ contactPerson: "Stale representative" }).expect(404);
  });

  it("preserves access to a legacy company with unknown registration details", async () => {
    const owner = await fixture(["business"]);
    const business = await database.client.businessClient.create({ data: {
      name: "Historic business", contactEmail: owner.emailNormalized, designatedAccountId: owner.id, statusCode: "active",
    } });
    const token = await signIn(owner.emailNormalized);
    const response = await request(app).get(`${api}/businesses/${business.id}/registration`).set("Authorization", token).expect(200);
    expect(response.body.data).toMatchObject({ businessId: business.id, registrationJurisdiction: null, registrationNumber: null,
      contactPerson: null, contactPhone: null, businessAddress: null });
    await request(app).patch(`${api}/businesses/${business.id}/registration`).set("Authorization", token)
      .send({ contactPerson: "Existing representative" }).expect(200);
  });
  afterAll(async () => { await database?.disconnect(); });

  it("requires invitation, authentication, valid details and a PDF certificate", async () => {
    const invited = await fixture([], { invited: true });
    const regular = await fixture(["customer"]);
    const token = await signIn(invited.emailNormalized);
    await request(app).post(applications).send(registration()).expect(401);
    await submit(await signIn(regular.emailNormalized), registration()).expect(403);
    await request(app).post(applications).set("Authorization", token).send(registration()).expect(400);
    await submit(token, registration({ registrationJurisdiction: "GHA" })).expect(400);
    await submit(token, registration({ registrationJurisdiction: "ß" })).expect(400);
    await submit(token, registration({ registrationNumber: "CS-ß123" })).expect(400);
    await submit(token, registration({ contactPhone: "123456" })).expect(400);
    await submit(token, registration({ certificateBase64: Buffer.from("invalid certificate").toString("base64") })).expect(400);
    await submit(token, registration({ certificateBase64: "!!!!!!!!!!!!!!!!" })).expect(400);
    await submit(token, registration({ businessAddress: "", companyName: "" })).expect(400);
    await submit(token, registration({ companyName: "Invalid\u0000company" })).expect(400);
    await submit(token, registration({ contactPerson: "Invalid\u0000name" })).expect(400);
    await submit(token, registration({ businessAddress: "Invalid\u0000address" })).expect(400);
    await submit(token, registration({ certificateBase64: Buffer.alloc(1048577).toString("base64") })).expect(400);
    await submit(token, registration({ certificateBase64: Buffer.alloc(1500000).toString("base64") })).expect(413);
    const result = await submit(token, registration({ registrationNumber: "cs- 123-" + randomUUID() })).expect(201);
    expect(result.body.data).toMatchObject({ accountId: invited.id, registrationJurisdiction: "GH",
      verificationStatus: "pending", certificateSha256: createHash("sha256").update(pdf).digest("hex") });
    expect(result.body.data.registrationNumber).toMatch(/^CS-123-/);
    expect(result.body.data).not.toHaveProperty("certificateBase64");
    expect(result.body.data.businessId).toBeUndefined();
  });

  it("replays the same registration but rejects conflicting and concurrent duplicate registrations", async () => {
    const owner = await fixture([], { invited: true });
    const other = await fixture([], { invited: true });
    const token = await signIn(owner.emailNormalized);
    const otherToken = await signIn(other.emailNormalized);
    const payload = registration();
    const key = randomUUID();
    const first = await submit(token, payload, key).expect(201);
    const repeated = await submit(token, payload, key).expect(201);
    expect(repeated.body).toEqual(first.body);
    await submit(token, { ...payload, companyName: "Conflicting payload" }, key).expect(409);
    await submit(otherToken, { ...payload, registrationJurisdiction: "GH", registrationNumber: payload.registrationNumber.toUpperCase() }).expect(409);
    const competing = registration();
    const responses = await Promise.all([submit(token, competing), submit(otherToken, competing)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it("enforces applicant and staff access while delivering the certificate only to authorised reviewers", async () => {
    const owner = await fixture([], { invited: true });
    const other = await fixture([], { invited: true });
    const unscoped = await fixture(["admin"]);
    const reviewer = await fixture(["admin", "business_verifier"]);
    const token = await signIn(owner.emailNormalized);
    const otherToken = await signIn(other.emailNormalized);
    const unscopedToken = await signIn(unscoped.emailNormalized);
    const reviewerToken = await signIn(reviewer.emailNormalized);
    const result = await submit(token, registration()).expect(201);
    const id = result.body.data.applicationId;
    await request(app).get(`${applications}/${id}`).set("Authorization", otherToken).expect(404);
    await request(app).get(`${applications}/${id}`).set("Authorization", token).expect(200);
    const listing = await request(app).get(applications).set("Authorization", token).expect(200);
    expect(listing.body.data.items).toEqual(expect.arrayContaining([expect.objectContaining({ applicationId: id })]));
    const otherListing = await request(app).get(applications).set("Authorization", otherToken).expect(200);
    expect(otherListing.body.data.items).toEqual([]);
    await request(app).get(staff).set("Authorization", unscopedToken).expect(403);
    await request(app).get(`${staff}/${id}/certificate`).set("Authorization", token).expect(403);
    await request(app).get(`${staff}/${id}/certificate`).set("Authorization", unscopedToken).expect(403);
    const download = await request(app).get(`${staff}/${id}/certificate`).set("Authorization", reviewerToken).expect(200);
    expect(download.headers["content-type"]).toMatch(/^application\/pdf/);
    expect(download.headers["content-disposition"]).toMatch(/^attachment/);
    expect(download.headers["x-content-type-options"]).toBe("nosniff");
    expect(download.body).toEqual(pdf);
    await decide(unscopedToken, id, true, "Unscoped").expect(403);
    await request(app).put(`${api}/admin/business-invitations/${owner.id}/verification`).set("Authorization", reviewerToken)
      .send({ verified: true, reason: "Legacy approval cannot bypass the certificate workflow" }).expect(409);
  });

  it("preserves rejection and permits a distinct reapplication, then atomically approves only once", async () => {
    const owner = await fixture([], { invited: true });
    const reviewer = await fixture(["admin", "business_verifier"]);
    const token = await signIn(owner.emailNormalized);
    const staffToken = await signIn(reviewer.emailNormalized);
    const payload = registration();
    const firstKey = randomUUID();
    const first = await submit(token, payload, firstKey).expect(201);
    const rejectedId = first.body.data.applicationId;
    await decide(staffToken, rejectedId, false, "Invalid\u0000reason").expect(400);
    const rejection = await decide(staffToken, rejectedId, false, "Evidence not sufficient").expect(200);
    expect(rejection.body.data.verificationStatus).toBe("rejected");
    expect(await database.client.businessClient.count({ where: { designatedAccountId: owner.id } })).toBe(0);
    expect(await database.client.accountRole.count({ where: { accountId: owner.id, role: { code: "business" } } })).toBe(0);
    expect((await submit(token, payload, firstKey).expect(201)).body).toEqual(first.body);
    const secondKey = randomUUID();
    const second = await submit(token, payload, secondKey).expect(201);
    const id = second.body.data.applicationId;
    expect(id).not.toBe(rejectedId);
    const approvals = await Promise.all([1, 2].map(() => decide(staffToken, id, true, "Verified registration certificate")));
    approvals.forEach((response) => expect(response.status).toBe(200));
    const businessId = approvals[0].body.data.businessId;
    expect(approvals[1].body.data.businessId).toBe(businessId);
    expect((await submit(token, payload, secondKey).expect(201)).body).toEqual(second.body);
    expect(await database.client.businessClient.count({ where: { designatedAccountId: owner.id } })).toBe(1);
    expect(await database.client.accountRole.count({ where: { accountId: owner.id, role: { code: "business" } } })).toBe(1);
    await decide(staffToken, id, false, "Different result").expect(409);
    await submit(token, payload).expect(409);
    const original = await request(app).get(`${applications}/${rejectedId}`).set("Authorization", token).expect(200);
    expect(original.body.data.verificationStatus).toBe("rejected");
    await request(app).get(`${api}/businesses/${businessId}`).set("Authorization", token).expect(200);
  });

  it("scopes deactivation and registration changes to the individual business and audits status changes", async () => {
    const owner = await fixture([], { invited: true });
    const reviewer = await fixture(["admin", "business_verifier"]);
    const manager = await fixture(["admin", "business_status_manager"]);
    const other = await fixture(["business"]);
    const token = await signIn(owner.emailNormalized);
    const reviewerToken = await signIn(reviewer.emailNormalized);
    const managerToken = await signIn(manager.emailNormalized);
    const otherToken = await signIn(other.emailNormalized);
    const ids: string[] = [];
    for (const i of [1, 2]) {
      const created = await submit(token, registration({ companyName: `Company ${i}` })).expect(201);
      const approved = await decide(reviewerToken, created.body.data.applicationId, true, "Registration checked").expect(200);
      ids.push(approved.body.data.businessId);
    }
    const [first, second] = ids;
    const registrationPath = `${api}/businesses/${first}/registration`;
    const changePath = `${api}/admin/businesses/${first}/status`;
    await request(app).get(registrationPath).set("Authorization", otherToken).expect(404);
    await request(app).patch(registrationPath).set("Authorization", otherToken).send({ contactPhone: "+233250222222" }).expect(404);
    await request(app).patch(registrationPath).set("Authorization", token).send({ registrationNumber: "NEW" }).expect(400);
    const updated = await request(app).patch(registrationPath).set("Authorization", token).send({ contactPerson: "New Contact", contactPhone: "+233250222222" }).expect(200);
    expect(updated.body.data).toMatchObject({ businessId: first, contactPerson: "New Contact", contactPhone: "+233250222222" });
    await request(app).put(changePath).set("Authorization", reviewerToken).send({ status: "inactive", reason: "Administrative pause" }).expect(403);
    const inactive = await request(app).put(changePath).set("Authorization", managerToken).send({ status: "inactive", reason: "Administrative pause" }).expect(200);
    expect(inactive.body.data).toEqual({ businessId: first, status: "inactive" });
    await request(app).get(`${api}/businesses/${first}`).set("Authorization", token).expect(404);
    await request(app).get(registrationPath).set("Authorization", token).expect(404);
    await request(app).get(`${api}/businesses/${second}`).set("Authorization", token).expect(200);
    await request(app).put(changePath).set("Authorization", managerToken).send({ status: "active", reason: "Review complete" }).expect(200);
    await request(app).get(registrationPath).set("Authorization", token).expect(200);
    const audits = await database.client.accountAuditEvent.findMany({ where: { actorId: manager.id, targetId: first } });
    expect(audits).toEqual(expect.arrayContaining([expect.objectContaining({ decision: "inactive", reason: "Administrative pause", requestId: inactive.headers["x-request-id"] }),
      expect.objectContaining({ decision: "active", reason: "Review complete" })]));
  });
});
