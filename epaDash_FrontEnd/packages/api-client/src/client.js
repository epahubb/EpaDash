import axios from "axios";
import { APP_CONFIG } from "@epadash/config";
import { attachInterceptors } from "./interceptors.js";

/**
 * Central Axios HTTP transport (Section 11.3).
 * - Uses VITE_API_BASE_URL
 * - Includes credentials for HttpOnly refresh-cookie authentication
 * - Attaches request/response interceptors with coordinated 401 refresh
 */
export const apiClient = axios.create({
  baseURL: APP_CONFIG.API_BASE_URL,
  timeout: 15_000,
  withCredentials: true,
  headers: {
    Accept: "application/json",
  },
});

attachInterceptors(apiClient);
export { normalizeApiError } from "./errors.js";

