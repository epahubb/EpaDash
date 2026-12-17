import { describe, it, expect } from "vitest";
import { validateEnv } from "@epadash/config";
import {
  loginSchema,
  validateWithZod,
  isSafeRedirectPath,
  getSafeRedirectPath,
} from "@epadash/validation";
import { normalizeApiError, ApiError } from "@epadash/api-client";

describe("Config & Environment Validation", () => {
  it("parses valid environment configuration", () => {
    const config = validateEnv({
      env: {
        VITE_API_BASE_URL: "https://api.epadash.example/api/v1/",
        VITE_SOCKET_URL: "https://api.epadash.example/",
        VITE_APP_ENV: "staging",
        VITE_MAP_PUBLIC_KEY: "pk_test_123",
      },
      strict: true,
    });
    expect(config.apiBaseUrl).toBe("https://api.epadash.example/api/v1");
    expect(config.socketUrl).toBe("https://api.epadash.example");
    expect(config.isStaging).toBe(true);
  });

  it("throws in strict mode when VITE_API_BASE_URL is missing or production points to localhost", () => {
    expect(() =>
      validateEnv({ env: { VITE_APP_ENV: "development" }, strict: true })
    ).toThrow(/VITE_API_BASE_URL/);

    expect(() =>
      validateEnv({
        env: {
          VITE_API_BASE_URL: "http://localhost:8000/api/v1",
          VITE_APP_ENV: "production",
        },
        strict: true,
      })
    ).toThrow(/Production builds must not target localhost/);
  });
});

describe("Validation & Redirect Safety", () => {
  it("validates login credentials with Zod", () => {
    const invalid = validateWithZod(loginSchema, { email: "bad", password: "123" });
    expect(invalid.success).toBe(false);
    expect(invalid.errors.email).toBeDefined();
    expect(invalid.errors.password).toBeDefined();

    const valid = validateWithZod(loginSchema, {
      email: "user@epadash.com",
      password: "password123",
    });
    expect(valid.success).toBe(true);
  });

  it("rejects open redirect targets", () => {
    expect(isSafeRedirectPath("/orders/123")).toBe(true);
    expect(isSafeRedirectPath("//evil.com")).toBe(false);
    expect(isSafeRedirectPath("https://evil.com")).toBe(false);
    expect(getSafeRedirectPath("https://evil.com", "/dashboard")).toBe("/dashboard");
  });
});

describe("API Error Normalization", () => {
  it("normalizes generic Error instances into ApiError", () => {
    const normalized = normalizeApiError(new Error("Service unavailable"));
    expect(normalized).toBeInstanceOf(ApiError);
    expect(normalized.status).toBe(500);
    expect(normalized.code).toBe("GENERIC_ERROR");
    expect(normalized.message).toBe("Service unavailable");
  });
});

