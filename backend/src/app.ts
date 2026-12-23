import express from "express";
import { createHealthRoutes } from "./modules/health/routes.js";
import { handleErrors, HttpError } from "./middleware/errors.js";
import { log, requestContext, type Logger } from "./middleware/logging.js";
import { createAuthRoutes } from "./modules/auth/routes.js";
import type { AuthService } from "./modules/auth/service.js";
import { createAccountRoutes } from "./modules/accounts/routes.js";
import type { AccountService } from "./modules/accounts/service.js";
import { createBusinessRoutes } from "./modules/businesses/routes.js";
import type { BusinessService } from "./modules/businesses/service.js";
import { createBookingRoutes } from "./modules/bookings/routes.js";
import type { BookingService } from "./modules/bookings/service.js";

export function createApp(checkDatabase: () => Promise<void>, logger: Logger = log, auth?: AuthService, accounts?: AccountService, businesses?: BusinessService, bookings?: BookingService) {
  const app = express();
  app.disable("x-powered-by");
  app.use(requestContext(logger));
  if (auth && businesses) app.use("/api/v1", createBusinessRoutes(auth, businesses));
  app.use(express.json({ limit: "128kb" }));
  app.use("/api/v1", createHealthRoutes(checkDatabase));
  if (auth) app.use("/api/v1/auth", createAuthRoutes(auth));
  if (auth && accounts) app.use("/api/v1", createAccountRoutes(auth, accounts));
  if (auth && bookings) app.use("/api/v1", createBookingRoutes(auth, bookings));
  app.use((_req, _res, next) => next(new HttpError(404, "NOT_FOUND", "The requested route does not exist.")));
  app.use(handleErrors(logger));
  return app;
}
