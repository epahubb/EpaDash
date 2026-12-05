import { Router } from "express";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";

const emptyQuery = z.object({}).strict();

export function createHealthRoutes(checkDatabase: () => Promise<void>) {
  const router = Router();
  router.get("/health", (req, res) => {
    emptyQuery.parse(req.query);
    res.json({ data: { status: "ok" } });
  });
  router.get("/ready", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    emptyQuery.parse(req.query);
    try {
      await checkDatabase();
    } catch {
      throw new HttpError(503, "DATABASE_UNAVAILABLE", "Database is not ready.");
    }
    res.json({ data: { status: "ready" } });
  });
  return router;
}
