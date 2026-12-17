/**
 * Startup environment configuration validator (Section 14.1).
 * Validates required Vite public environment variables and ensures
 * production builds cannot accidentally point to localhost dev APIs.
 */

const VALID_APP_ENVS = ["development", "staging", "production", "test"];

function readMetaEnv(envOverride) {
  if (envOverride) return envOverride;
  if (typeof import.meta !== "undefined" && import.meta.env) {
    return import.meta.env;
  }
  if (typeof process !== "undefined" && process.env) {
    return process.env;
  }
  return {};
}

/**
 * Validates and returns normalized public frontend configuration.
 * Throws an explicit, developer-friendly Error when required variables
 * are missing or malformed.
 */
export function validateEnv(options = {}) {
  const { env: envOverride, strict = false } = options;
  const raw = readMetaEnv(envOverride);

  const apiBaseUrl = raw.VITE_API_BASE_URL || (strict ? "" : "http://localhost:8000/api/v1");
  const socketUrl = raw.VITE_SOCKET_URL || (strict ? "" : "http://localhost:8000");
  const appEnv = raw.VITE_APP_ENV || raw.MODE || "development";
  const mapPublicKey = raw.VITE_MAP_PUBLIC_KEY || "";

  const errors = [];

  if (!apiBaseUrl) {
    errors.push(
      "VITE_API_BASE_URL is required. Copy .env.example to .env and set VITE_API_BASE_URL."
    );
  } else {
    try {
      new URL(apiBaseUrl);
    } catch {
      errors.push(`VITE_API_BASE_URL must be a valid URL. Received: "${apiBaseUrl}"`);
    }
  }

  if (socketUrl) {
    try {
      new URL(socketUrl);
    } catch {
      errors.push(`VITE_SOCKET_URL must be a valid URL. Received: "${socketUrl}"`);
    }
  }

  if (!VALID_APP_ENVS.includes(appEnv)) {
    errors.push(
      `VITE_APP_ENV must be one of [${VALID_APP_ENVS.join(", ")}]. Received: "${appEnv}"`
    );
  }

  if (
    appEnv === "production" &&
    apiBaseUrl &&
    /localhost|127\.0\.0\.1/.test(apiBaseUrl)
  ) {
    errors.push(
      `Production builds must not target localhost (${apiBaseUrl}). Configure VITE_API_BASE_URL for production.`
    );
  }

  if (errors.length > 0) {
    const message = `[EpaDash Config Error]\n- ${errors.join("\n- ")}`;
    if (strict) {
      throw new Error(message);
    }
    if (typeof console !== "undefined") {
      console.warn(message);
    }
  }

  return {
    apiBaseUrl: apiBaseUrl.replace(/\/+$/, ""),
    socketUrl: socketUrl ? socketUrl.replace(/\/+$/, "") : "",
    appEnv,
    mapPublicKey,
    isDevelopment: appEnv === "development",
    isStaging: appEnv === "staging",
    isProduction: appEnv === "production",
  };
}

