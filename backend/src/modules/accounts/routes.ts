import { Router, type Request, type Response, type RequestHandler } from "express";
import { z } from "zod";
import { createAuthenticate } from "../auth/routes.js";
import type { AuthService } from "../auth/service.js";
import { forbidden, permissions, type AccountService } from "./service.js";

const id = z.uuid().transform((value) => value.toLowerCase());
const name = z.string().trim().min(1).max(255).refine((value) => !value.includes("\u0000"), "Text must not contain a null character.");
const reason = name;
const customerUpdate = z.strictObject({ name: name.optional(), phone: z.string().regex(/^\+[1-9][0-9]{6,14}$/).optional() })
  .refine((value) => value.name !== undefined || value.phone !== undefined, "Supply a name or phone number.");
const availability = z.strictObject({ available: z.boolean() });
const businessUpdate = z.strictObject({
  name: name.optional(), contactEmail: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
}).refine((value) => value.name !== undefined || value.contactEmail !== undefined, "Supply a name or contact email.");
const pageQuery = z.strictObject({ cursor: id.optional(), limit: z.string().regex(/^[0-9]+$/).transform(Number)
  .pipe(z.number().int().min(1).max(100)).optional().transform((value) => value ?? 25) });
const accountStatus = z.strictObject({ status: z.enum(["active", "inactive", "suspended"]), reason });
const riderVerification = z.strictObject({ verified: z.boolean(), reason: reason.optional() });
const businessVerification = z.strictObject({ verified: z.boolean(), reason });

export function requireRole(role: "customer" | "rider" | "business"): RequestHandler {
  return (_req, res, next) => {
    if (!res.locals.auth?.profile.roles.includes(role)) throw forbidden();
    next();
  };
}

export function requireStaffPermission(permission: typeof permissions[keyof typeof permissions]): RequestHandler {
  return (_req, res, next) => {
    const principal = res.locals.auth;
    if (!principal?.isAdministrator || !principal.profile.roles.includes("admin") || !principal.permissions.has(permission)) {
      throw forbidden();
    }
    next();
  };
}

export function createAccountRoutes(auth: AuthService, accounts: AccountService) {
  const router = Router();
  const authenticated = createAuthenticate(auth);
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  const customer = [noStore, authenticated, requireRole("customer")];
  const rider = [noStore, authenticated, requireRole("rider")];
  const business = [noStore, authenticated, requireRole("business")];
  const staff = (permission: typeof permissions[keyof typeof permissions]) => [noStore, authenticated, requireStaffPermission(permission)];
  const context = (locals: { auth?: { profile: { accountId: string } }; requestId?: string }) =>
    ({ actorId: locals.auth!.profile.accountId, requestId: locals.requestId! });

  router.get("/customers/me", customer, async (_req: Request, res: Response) => {
    res.json({ data: await accounts.getCustomer(context(res.locals).actorId) });
  });
  router.patch("/customers/me", customer, async (req: Request, res: Response) => {
    res.json({ data: await accounts.updateCustomer(context(res.locals), customerUpdate.parse(req.body)) });
  });
  router.get("/riders/me", rider, async (_req: Request, res: Response) => {
    res.json({ data: await accounts.getRider(context(res.locals).actorId) });
  });
  router.put("/riders/me/availability", rider, async (req: Request, res: Response) => {
    res.json({ data: await accounts.updateAvailability(context(res.locals), availability.parse(req.body).available) });
  });
  router.get("/businesses/:businessId", business, async (req: Request, res: Response) => {
    res.json({ data: await accounts.getBusiness(context(res.locals).actorId, id.parse(req.params.businessId)) });
  });
  router.patch("/businesses/:businessId", business, async (req: Request, res: Response) => {
    res.json({ data: await accounts.updateBusiness(context(res.locals), id.parse(req.params.businessId), businessUpdate.parse(req.body)) });
  });
  router.get("/admin/accounts", staff(permissions.readAccounts), async (req: Request, res: Response) => {
    res.json({ data: await accounts.listAccounts(pageQuery.parse(req.query)) });
  });
  router.put("/admin/accounts/:accountId/status", staff(permissions.manageAccountStatus), async (req: Request, res: Response) => {
    res.json({ data: await accounts.setAccountStatus(context(res.locals), id.parse(req.params.accountId), accountStatus.parse(req.body)) });
  });
  router.put("/admin/riders/:riderId/verification", staff(permissions.verifyRiders), async (req: Request, res: Response) => {
    res.json({ data: await accounts.setRiderVerification(context(res.locals), id.parse(req.params.riderId), riderVerification.parse(req.body)) });
  });
  router.get("/admin/business-invitations", staff(permissions.verifyBusinesses), async (req: Request, res: Response) => {
    res.json({ data: await accounts.listBusinessInvitations(pageQuery.parse(req.query)) });
  });
  router.put("/admin/business-invitations/:accountId/verification", staff(permissions.verifyBusinesses), async (req: Request, res: Response) => {
    res.json({ data: await accounts.setBusinessVerification(context(res.locals), id.parse(req.params.accountId), businessVerification.parse(req.body)) });
  });

  return router;
}
