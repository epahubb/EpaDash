import { apiClient } from "./client.js";
import { normalizeApiError } from "./errors.js";

function unwrap(response) {
  const raw = response.data;
  if (raw && typeof raw === "object" && "success" in raw && "data" in raw) {
    return raw;
  }
  return {
    success: true,
    message: "Operation successful",
    data: raw,
  };
}

/**
 * Generic typed HTTP service wrapping the shared Axios client.
 */
export class ApiService {
  static async get(url, config) {
    try {
      const response = await apiClient.get(url, config);
      return unwrap(response);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  static async post(url, data, config) {
    try {
      const response = await apiClient.post(url, data, {
        headers: { "Content-Type": "application/json", ...config?.headers },
        ...config,
      });
      return unwrap(response);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  static async put(url, data, config) {
    try {
      const response = await apiClient.put(url, data, {
        headers: { "Content-Type": "application/json", ...config?.headers },
        ...config,
      });
      return unwrap(response);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  static async patch(url, data, config) {
    try {
      const response = await apiClient.patch(url, data, {
        headers: { "Content-Type": "application/json", ...config?.headers },
        ...config,
      });
      return unwrap(response);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  static async delete(url, config) {
    try {
      const response = await apiClient.delete(url, config);
      return unwrap(response);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  /**
   * Multipart upload helper — allows browser to set multipart boundary automatically
   * and uses a longer default timeout (Section 11.3).
   */
  static async upload(url, formData, config = {}) {
    try {
      const response = await apiClient.post(url, formData, {
        timeout: 60_000,
        ...config,
      });
      return unwrap(response);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }
}

export { normalizeApiError } from "./errors.js";

