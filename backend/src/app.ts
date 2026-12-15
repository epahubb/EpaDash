import express from "express";
import { createHealthRoutes } from "./modules/health/routes.js";
import { handleErrors, HttpError } from "./middleware/errors.js";
import { log, requestContext, type Logger } from "./middleware/logging.js";
import { createAuthRoutes } from "./modules/auth/routes.js";
import type { AuthService } from "./modules/auth/service.js";

export function createApp(checkDatabase: () => Promise<void>, logger: Logger = log, auth?: AuthService) {
  const app = express();
  app.disable("x-powered-by");
  app.use(requestContext(logger));
  app.use(express.json({ limit: "128kb" }));
  app.use("/api/v1", createHealthRoutes(checkDatabase));
  if (auth) app.use("/api/v1/auth", createAuthRoutes(auth));
  app.use((_req, _res, next) => next(new HttpError(404, "NOT_FOUND", "The requested route does not exist.")));
  app.use(handleErrors(logger));
  return app;
}
