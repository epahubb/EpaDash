import axios from "axios";
import { DEFAULT_ERROR_MESSAGE } from "@epadash/config";

/**
 * Normalised ApiError shape (Section 11.5).
 * Ensures UI components and feature hooks never depend on Axios internals.
 */
export class ApiError extends Error {
  /**
   * @param {{ status: number|null, code: string, message: string, fieldErrors?: Record<string, string[]>, errors?: Record<string, string|string[]> }} shape
   */
  constructor(shape) {
    super(shape.message);
    this.name = "ApiError";
    this.status = shape.status;
    this.code = shape.code;
    this.fieldErrors = shape.fieldErrors;
    this.errors = shape.errors ?? shape.fieldErrors;
  }
}

function normalizeFieldErrors(rawErrors) {
  if (!rawErrors || typeof rawErrors !== "object") return undefined;
  const normalized = {};
  for (const [key, val] of Object.entries(rawErrors)) {
    if (Array.isArray(val)) {
      normalized[key] = val.map(String);
    } else if (typeof val === "string") {
      normalized[key] = [val];
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

/**
 * Converts Axios or runtime exceptions into a stable ApiError instance.
 * @param {unknown} error
 * @returns {ApiError}
 */
export function normalizeApiError(error) {
  if (error instanceof ApiError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    if (!error.response) {
      const isTimeout = error.code === "ECONNABORTED";
      return new ApiError({
        status: isTimeout ? 408 : null,
        code: isTimeout ? "REQUEST_TIMEOUT" : "NETWORK_ERROR",
        message:
          error.message === "Network Error"
            ? "Network connectivity issue. Please check your internet connection."
            : error.message || DEFAULT_ERROR_MESSAGE,
      });
    }

    const status = error.response.status;
    const data = error.response.data;
    const fieldErrors = normalizeFieldErrors(data?.fieldErrors ?? data?.errors);

    return new ApiError({
      status,
      code: data?.code || error.code || `HTTP_${status}`,
      message: data?.message || error.message || DEFAULT_ERROR_MESSAGE,
      fieldErrors,
      errors: data?.errors ?? fieldErrors,
    });
  }

  if (error instanceof Error) {
    return new ApiError({
      status: 500,
      code: "GENERIC_ERROR",
      message: error.message || DEFAULT_ERROR_MESSAGE,
    });
  }

  return new ApiError({
    status: 500,
    code: "UNKNOWN_ERROR",
    message: DEFAULT_ERROR_MESSAGE,
  });
}

