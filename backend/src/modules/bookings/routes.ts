import { Router, type Request, type Response, type RequestHandler } from "express";
import { HttpError } from "../../middleware/errors.js";
import { createAuthenticate } from "../auth/routes.js";
import type { AuthService } from "../auth/service.js";
import type { BookingService } from "./service.js";
import { bookingInput, keyInput, pagination, quoteInput, reference, updateInput } from "./validation.js";

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
};
const requireJson: RequestHandler = (req, _res, next) => {
  if (!req.is("application/json")) throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Use application/json.");
  next();
};

export function createBookingRoutes(auth: AuthService, bookings: BookingService) {
  const router = Router();
  const principal = [noStore, createAuthenticate(auth)];
  const context = (res: Response) => ({ actorId: res.locals.auth!.profile.accountId, requestId: res.locals.requestId! });
  router.post("/quotes", principal, requireJson, async (req: Request, res: Response) => {
    res.status(201).json({ data: await bookings.createQuote(context(res), quoteInput.parse(req.body)) });
  });
  router.post("/bookings", principal, requireJson, async (req: Request, res: Response) => {
    res.status(201).json({ data: await bookings.createBooking(context(res), keyInput.parse(req.get("Idempotency-Key")), bookingInput.parse(req.body)) });
  });
  router.get("/bookings", principal, async (req: Request, res: Response) => {
    res.json({ data: await bookings.listBookings(context(res).actorId, pagination.parse(req.query)) });
  });
  router.get("/bookings/:deliveryReference", principal, async (req: Request, res: Response) => {
    res.json({ data: await bookings.getBooking(context(res).actorId, reference.parse(req.params.deliveryReference)) });
  });
  router.patch("/bookings/:deliveryReference", principal, requireJson, async (req: Request, res: Response) => {
    res.json({ data: await bookings.updateBooking(context(res), reference.parse(req.params.deliveryReference), keyInput.parse(req.get("Idempotency-Key")), updateInput.parse(req.body)) });
  });
  return router;
}
