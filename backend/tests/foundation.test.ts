import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { readEnvironment } from "../src/config/env.js";
import { handleErrors } from "../src/middleware/errors.js";
import { requestContext } from "../src/middleware/logging.js";

describe("environment configuration", () => {
  it("defaults the development bind address and port", () => {
    expect(readEnvironment({ DATABASE_URL: "postgresql://test:local@127.0.0.1/epadash" }))
      .toMatchObject({ HOST: "127.0.0.1", PORT: 3000, NODE_ENV: "development" });
  });

  it("enforces verified production TLS and validates the database budget", () => {
    const url = "postgresql://test:local@db.example.test/epadash";
    expect(() => readEnvironment({ NODE_ENV: "production", DATABASE_URL: url })).toThrow(/DATABASE_URL/);
    expect(() => readEnvironment({ NODE_ENV: "production", DATABASE_URL: url + "?sslmode=verify-full&ssl=0" }))
      .toThrow(/DATABASE_URL/);
    expect(readEnvironment({
      NODE_ENV: "production", DATABASE_URL: url + "?sslmode=verify-full", DB_POOL_MAX: "4", DB_STATEMENT_TIMEOUT_MS: "5000",
    })).toMatchObject({ DB_POOL_MAX: 4, DB_STATEMENT_TIMEOUT_MS: 5000 });
    expect(() => readEnvironment({ DATABASE_URL: url, DB_POOL_MAX: "0", DB_STATEMENT_TIMEOUT_MS: "-1" }))
      .toThrow(/DB_POOL_MAX, DB_STATEMENT_TIMEOUT_MS/);
  });

  it("names invalid keys without disclosing their values", () => {
    expect(() => readEnvironment({ DATABASE_URL: "private-value", PORT: "-1" }))
      .toThrow(/^Missing or invalid configuration: PORT, DATABASE_URL$/);
    expect(() => readEnvironment({})).toThrow(/DATABASE_URL/);
  });
});

describe("HTTP foundation", () => {
  it("serves liveness and emits a correlated request log", async () => {
    const check = vi.fn();
    const logger = vi.fn();
    const response = await request(createApp(check, logger)).get("/api/v1/health").expect(200);
    expect(response.body).toEqual({ data: { status: "ok" } });
    expect(response.get("X-Request-Id")).toMatch(/^[a-f0-9-]{36}$/);
    expect(logger).toHaveBeenCalledWith("info", "http.request", expect.objectContaining({
      requestId: response.get("X-Request-Id"), status: 200,
    }));
    expect(check).not.toHaveBeenCalled();
  });

  it("reports readiness only when the database check succeeds", async () => {
    const check = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("private hostname"));
    const app = createApp(check, vi.fn());
    const ready = await request(app).get("/api/v1/ready").expect(200);
    expect(ready.body).toEqual({ data: { status: "ready" } });
    const failed = await request(app).get("/api/v1/ready").expect(503);
    expect(failed.body).toMatchObject({ code: "DATABASE_UNAVAILABLE", requestId: failed.get("X-Request-Id") });
    expect(failed.text).not.toContain("private hostname");
  });

  it("validates queries, rejects malformed JSON, and handles missing routes", async () => {
    const app = createApp(vi.fn(), vi.fn());
    const invalid = await request(app).get("/api/v1/health?unexpected=true").expect(400);
    expect(invalid.body).toMatchObject({ code: "INVALID_REQUEST", details: [{ field: "query" }] });
    const malformed = await request(app).post("/api/v1/missing").type("json").send("{").expect(400);
    expect(malformed.body.code).toBe("INVALID_JSON");
    const oversized = await request(app).post("/api/v1/missing").type("json")
      .send(JSON.stringify({ body: "x".repeat(128 * 1024) })).expect(413);
    expect(oversized.body.code).toBe("BODY_TOO_LARGE");
    const missing = await request(app).get("/api/v1/missing").expect(404);
    expect(missing.body.code).toBe("NOT_FOUND");
  });

  it("suppresses internal error details and correlates the error log", async () => {
    const logger = vi.fn();
    const app = express();
    app.use(requestContext(logger));
    app.get("/", () => { throw new Error("private-value"); });
    app.use(handleErrors(logger));
    const response = await request(app).get("/").expect(500);
    expect(response.body).toMatchObject({ code: "INTERNAL_ERROR", requestId: response.get("X-Request-Id") });
    expect(response.text).not.toContain("private-value");
    expect(logger).toHaveBeenCalledWith("error", "http.unexpected_error", { requestId: response.get("X-Request-Id") });
    expect(JSON.stringify(logger.mock.calls)).not.toContain("private-value");
  });

  it.each([
    ["Content-Type", "application/json; charset=iso-8859-1"],
    ["Content-Encoding", "unsupported"],
  ])("returns 415 for an unsupported %s without logging an internal failure", async (header, value) => {
    const logger = vi.fn();
    const response = await request(createApp(vi.fn(), logger)).post("/api/v1/missing")
      .type("json").set(header, value).send("{}").expect(415);
    expect(response.body).toMatchObject({
      code: "UNSUPPORTED_MEDIA_TYPE", requestId: response.get("X-Request-Id"),
    });
    expect(logger).not.toHaveBeenCalledWith("error", "http.unexpected_error", expect.anything());
  });
});
