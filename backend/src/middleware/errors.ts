import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import type { Logger } from "./logging.js";

export class HttpError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

export function handleErrors(logger: Logger): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const requestId = res.locals.requestId;
    if (error instanceof HttpError) {
      if (error.status >= 500) logger("warn", "http.service_unavailable", { requestId, code: error.code });
      res.status(error.status).json({ code: error.code, message: error.message, requestId });
      return;
    }
    if (error instanceof ZodError) {
      const details = error.issues.map(({ path, message }) => ({ field: path.join(".") || "query", message }));
      res.status(400).json({ code: "INVALID_REQUEST", message: "Check the request fields.", requestId, details });
      return;
    }
    if (error?.type === "entity.parse.failed" || error?.type === "entity.too.large") {
      const tooLarge = error.type === "entity.too.large";
      res.status(tooLarge ? 413 : 400).json({
        code: tooLarge ? "BODY_TOO_LARGE" : "INVALID_JSON",
        message: tooLarge ? "Request body exceeds the size limit." : "Send valid JSON.",
        requestId,
      });
      return;
    }
    if (error?.type === "charset.unsupported" || error?.type === "encoding.unsupported") {
      res.status(415).json({
        code: "UNSUPPORTED_MEDIA_TYPE",
        message: "The request body uses an unsupported charset or encoding.",
        requestId,
      });
      return;
    }
    logger("error", "http.unexpected_error", { requestId });
    res.status(500).json({ code: "INTERNAL_ERROR", message: "An unexpected error occurred.", requestId });
  };
}
