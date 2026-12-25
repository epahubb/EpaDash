import { Router, type RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";
import { digestToken, tokenPattern } from "./credentials.js";
import type { AuthService } from "./service.js";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const name = z.string().trim().min(1).max(255).refine((value) => !value.includes("\u0000"), "Text must not contain a null character.");
const password = z.string().min(12).max(128);
const proofToken = z.string().regex(tokenPattern);
const registration = z.strictObject({ name, email, password });
export const invitation = z.strictObject({ name, email });
const staffInvitation = invitation.extend({ reason: name });
const businessRegistration = staffInvitation.extend({ companyName: name, contactEmail: email.optional() });
const loginRequest = z.strictObject({ email, password: z.string().min(1).max(128) });
const refreshRequest = z.strictObject({ refreshToken: z.string().min(1) });
const requestEmail = z.strictObject({ email });
const resetRequest = z.strictObject({ resetToken: z.string().min(1), password });
const verificationRequest = z.strictObject({ verificationToken: proofToken, password });

type AuthPrincipal = Awaited<ReturnType<AuthService["authenticate"]>>;

declare global {
  namespace Express {
    interface Locals {
      auth?: AuthPrincipal;
    }
  }
}

export function createAuthenticate(service: AuthService): RequestHandler {
  return async (req, res, next) => {
    const header = req.get("Authorization") ?? "";
    const token = /^Bearer ([A-Za-z0-9_.-]{1,2048})$/i.exec(header)?.[1];
    if (!token) throw new HttpError(401, "UNAUTHENTICATED", "A valid access token is required.");
    res.locals.auth = await service.authenticate(token);
    next();
  };
}

const requireProvisioningAccess: RequestHandler = (_req, res, next) => {
  const auth = res.locals.auth;
  if (!auth?.isAdministrator || !auth.profile.roles.includes("admin") || !auth.permissions.has("accounts:provision")) {
    throw new HttpError(403, "FORBIDDEN", "Account provisioning permission is required.");
  }
  next();
};

function authRateLimit(limit: number, byAccount = false) {
  return rateLimit({
    windowMs: 15 * 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    ...(byAccount && { keyGenerator: (req) => {
      const parsed = email.safeParse(req.body?.email);
      return parsed.success ? digestToken(parsed.data) : ipKeyGenerator(req.ip ?? "");
    } }),
    handler: (_req, _res, next) => next(new HttpError(429, "RATE_LIMITED", "Too many requests. Try again later.")),
  });
}

export function createAuthRoutes(service: AuthService) {
  const router = Router();
  const authenticate = createAuthenticate(service);
  const publicRegistrationLimit = authRateLimit(10);
  const provisioningLimit = authRateLimit(30);
  const loginLimit = authRateLimit(15);
  const accountLoginLimit = authRateLimit(8, true);
  const tokenLimit = authRateLimit(60);
  const challengeRequestLimit = authRateLimit(10);
  const accountRecoveryLimit = authRateLimit(5, true);
  const accountVerificationLimit = authRateLimit(5, true);
  const challengeSubmitLimit = authRateLimit(20);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  router.post("/register", publicRegistrationLimit, async (req, res) => {
    const data = await service.register({ ...registration.parse(req.body), role: "customer" });
    res.status(201).json({ data });
  });
  router.post("/register/rider", provisioningLimit, authenticate, requireProvisioningAccess, async (req, res) => {
    const data = await service.register({ ...staffInvitation.parse(req.body), role: "rider", actorId: res.locals.auth!.profile.accountId });
    res.status(201).json({ data });
  });
  router.post("/register/business", provisioningLimit, authenticate, requireProvisioningAccess, async (req, res) => {
    const data = await service.register({ ...businessRegistration.parse(req.body), role: "business", actorId: res.locals.auth!.profile.accountId });
    res.status(201).json({ data });
  });
  router.post("/login", loginLimit, accountLoginLimit, async (req, res) => {
    const input = loginRequest.parse(req.body);
    res.json({ data: await service.login(input.email, input.password) });
  });
  router.post("/refresh", tokenLimit, async (req, res) => {
    const { refreshToken } = refreshRequest.parse(req.body);
    res.json({ data: await service.refresh(refreshToken) });
  });
  router.post("/logout", async (req, res) => {
    const { refreshToken } = refreshRequest.parse(req.body);
    await service.logout(refreshToken);
    res.status(204).end();
  });
  router.get("/me", authenticate, (_req, res) => {
    res.json({ data: res.locals.auth!.profile });
  });
  router.post("/forgot-password", challengeRequestLimit, accountRecoveryLimit, (req, res) => {
    const input = requestEmail.parse(req.body);
    service.requestChallenge(input.email, "PASSWORD_RESET");
    res.status(202).end();
  });
  router.post("/reset-password", challengeSubmitLimit, async (req, res) => {
    const input = resetRequest.parse(req.body);
    await service.resolveChallenge(input.resetToken, "PASSWORD_RESET", input.password);
    res.status(204).end();
  });
  router.post("/resend-verification", challengeRequestLimit, accountVerificationLimit, (req, res) => {
    const input = requestEmail.parse(req.body);
    service.requestChallenge(input.email, "EMAIL_VERIFICATION");
    res.status(202).end();
  });
  router.post("/verify-email", challengeSubmitLimit, async (req, res) => {
    const input = verificationRequest.parse(req.body);
    await service.resolveChallenge(input.verificationToken, "EMAIL_VERIFICATION", input.password);
    res.status(204).end();
  });

  return router;
}
