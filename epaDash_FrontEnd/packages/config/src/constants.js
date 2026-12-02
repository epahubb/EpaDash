import { validateEnv } from "./env.js";

const resolved = validateEnv({ strict: false });

export const APP_CONFIG = {
  API_BASE_URL: resolved.apiBaseUrl,
  SOCKET_URL: resolved.socketUrl,
  APP_ENV: resolved.appEnv,
  MAP_PUBLIC_KEY: resolved.mapPublicKey,
  AUTH_TOKEN_KEY: "epadash_access_token",
  REFRESH_TOKEN_KEY: "epadash_refresh_token",
};

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
};

/**
 * Suggested initial TanStack Query stale times (ms) per Section 9.1.
 */
export const QUERY_STALE_TIMES = {
  ORDER_STATUS: 0,
  PAYMENT_STATUS: 0,
  BUSINESS_LIST: 60 * 1000,
  PRODUCT_LIST: 60 * 1000,
  BUSINESS_DETAIL: 5 * 60 * 1000,
  REPORTS: 5 * 60 * 1000,
  PROFILE: 5 * 60 * 1000,
};

export const DEFAULT_ERROR_MESSAGE = "An unexpected error occurred. Please try again.";

