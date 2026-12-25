import express, { Router, type Request, type Response, type RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";
import { createAuthenticate } from "../auth/routes.js";
import type { AuthService } from "../auth/service.js";
import { requireRole, requireStaffPermission } from "../accounts/routes.js";
import { permissions } from "../accounts/service.js";
import type { BusinessService } from "./service.js";

const id = z.uuid().transform((value) => value.toLowerCase());
const name = z.string().trim().min(1).max(255).refine((value) => !value.includes("\u0000"), "Text must not contain a null character.");
const contactEmail = z.string().trim().toLowerCase().pipe(z.email().max(254));
const phone = z.string().trim().regex(/^\+[1-9][0-9]{6,14}$/);
const address = z.string().trim().min(1).max(500).refine((value) => !value.includes("\u0000"), "Text must not contain a null character.");
const jurisdiction = z.string().trim().regex(/^[A-Za-z]{2}$/).toUpperCase();
const registrationNumber = z.string().max(128).regex(/^[A-Za-z0-9./\s-]+$/).transform((value) => value.replace(/\s/g, "").toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9./-]{0,63}$/));
const certificate = z.string().max(1398104).transform((value, ctx) => {
  const bytes = Buffer.from(value, "base64");
  if (bytes.length < 10 || bytes.length > 1048576 || bytes.toString("base64") !== value
      || !/^%PDF-[12]\.[0-9]/.test(bytes.subarray(0, 12).toString("ascii"))
      || !/%%EOF[\x09\x0a\x0d\x20]*$/.test(bytes.subarray(-64).toString("latin1"))) {
    ctx.addIssue({ code: "custom", message: "Supply a base64-encoded PDF certificate of at most 1 MiB." });
    return z.NEVER;
  }
  return bytes;
});
const application = z.strictObject({
  companyName: name, registrationJurisdiction: jurisdiction, registrationNumber,
  contactPerson: name, contactEmail, contactPhone: phone, businessAddress: address, certificateBase64: certificate,
});
const update = z.strictObject({ contactPerson: name.optional(), contactPhone: phone.optional(), businessAddress: address.optional() })
  .refine((value) => Object.keys(value).length > 0, "Supply at least one contact field.");
const decision = z.strictObject({ verified: z.boolean(), reason: name });
const status = z.strictObject({ status: z.enum(["active", "inactive"]), reason: name });
const pageQuery = z.strictObject({ cursor: id.optional(), limit: z.string().regex(/^[0-9]+$/).transform(Number)
  .pipe(z.number().int().min(1).max(100)).optional().transform((value) => value ?? 25) });
const idempotencyKey = z.string().min(1).max(128).regex(/^[!-~]+$/);
const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
};
const requireJson: RequestHandler = (req, _res, next) => {
  if (!req.is("application/json")) throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Use application/json.");
  next();
};
const json = [requireJson, express.json({ limit: "128kb" })];

export function createBusinessRoutes(auth: AuthService, businesses: BusinessService) {
  const router = Router();
  const authenticated = createAuthenticate(auth);
  const principal = [noStore, authenticated];
  const owner = [...principal, requireRole("business")];
  const staff = (permission: typeof permissions[keyof typeof permissions]) => [...principal, requireStaffPermission(permission)];
  const context = (res: Response) => ({ actorId: res.locals.auth!.profile.accountId, requestId: res.locals.requestId! });

  router.post("/business-applications", principal, requireJson, express.json({ limit: "1500kb" }), async (req: Request, res: Response) => {
    const key = idempotencyKey.parse(req.get("Idempotency-Key"));
    const { certificateBase64, ...details } = application.parse(req.body);
    const result = await businesses.submit(context(res), key, { ...details, certificate: certificateBase64 });
    res.status(201).json({ data: result });
  });
  router.get("/business-applications", principal, async (req: Request, res: Response) => {
    res.json({ data: await businesses.listApplications(pageQuery.parse(req.query), context(res).actorId) });
  });
  router.get("/business-applications/:applicationId", principal, async (req: Request, res: Response) => {
    res.json({ data: await businesses.getApplication(context(res).actorId, id.parse(req.params.applicationId)) });
  });
  router.get("/admin/business-applications", staff(permissions.verifyBusinesses), async (req: Request, res: Response) => {
    res.json({ data: await businesses.listApplications(pageQuery.parse(req.query)) });
  });
  router.get("/admin/business-applications/:applicationId/certificate", staff(permissions.verifyBusinesses), async (req: Request, res: Response) => {
    const data = await businesses.certificate(context(res), id.parse(req.params.applicationId));
    res.type("application/pdf").attachment("business-registration-certificate.pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(data);
  });
  router.put("/admin/business-applications/:applicationId/verification", staff(permissions.verifyBusinesses), json, async (req: Request, res: Response) => {
    res.json({ data: await businesses.decide(context(res), id.parse(req.params.applicationId), decision.parse(req.body)) });
  });
  router.get("/businesses/:businessId/registration", owner, async (req: Request, res: Response) => {
    res.json({ data: await businesses.getRegistration(context(res).actorId, id.parse(req.params.businessId)) });
  });
  router.patch("/businesses/:businessId/registration", owner, json, async (req: Request, res: Response) => {
    res.json({ data: await businesses.updateRegistration(context(res), id.parse(req.params.businessId), update.parse(req.body)) });
  });
  router.put("/admin/businesses/:businessId/status", staff(permissions.manageBusinessStatus), json, async (req: Request, res: Response) => {
    res.json({ data: await businesses.setStatus(context(res), id.parse(req.params.businessId), status.parse(req.body)) });
  });
  return router;
}
