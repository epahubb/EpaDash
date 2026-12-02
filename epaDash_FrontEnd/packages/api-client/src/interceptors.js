import axios from "axios";
import { APP_CONFIG } from "@epadash/config";
import { normalizeApiError } from "./errors.js";

/**
 * Decoupled token/session hooks registered by @epadash/auth at startup.
 * Keeps @epadash/api-client free of React UI or store dependencies.
 */
let tokenBridge = {
  getAccessToken: () => null,
  setAccessToken: () => {},
  onRefreshFailed: () => {},
};

export function configureApiAuthBridge(bridge) {
  tokenBridge = { ...tokenBridge, ...bridge };
}

let refreshPromise = null;

async function performSingleRefresh() {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(
        `${APP_CONFIG.API_BASE_URL}/auth/refresh`,
        {},
        {
          withCredentials: true,
          timeout: 10_000,
          headers: {
            Accept: "application/json",
            "X-Request-Client": "EpaDash-Frontend",
          },
        }
      )
      .then((res) => {
        const payload = res.data?.data ?? res.data;
        const accessToken = payload?.accessToken ?? null;
        if (!accessToken) {
          throw new Error("Refresh response did not contain an access token.");
        }
        tokenBridge.setAccessToken(accessToken, payload);
        return accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export function attachInterceptors(client) {
  client.interceptors.request.use(
    (config) => {
      const token = tokenBridge.getAccessToken?.();
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      if (config.headers) {
        config.headers["X-Request-Client"] = "EpaDash-Frontend";
        // For FormData payloads, omit Content-Type so the browser sets the multipart boundary
        if (
          typeof FormData !== "undefined" &&
          config.data instanceof FormData &&
          config.headers["Content-Type"]
        ) {
          delete config.headers["Content-Type"];
        }
      }
      return config;
    },
    (error) => Promise.reject(normalizeApiError(error))
  );

  client.interceptors.response.use(
    (response) => response,
    async (error) => {
      const originalRequest = error?.config;
      const isAuthRefreshCall = originalRequest?.url?.includes("/auth/refresh");

      if (
        error?.response?.status === 401 &&
        originalRequest &&
        !originalRequest._retry &&
        !isAuthRefreshCall
      ) {
        originalRequest._retry = true;
        try {
          const nextAccessToken = await performSingleRefresh();
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${nextAccessToken}`;
          }
          return client(originalRequest);
        } catch (refreshError) {
          tokenBridge.onRefreshFailed?.();
          return Promise.reject(normalizeApiError(refreshError));
        }
      }

      return Promise.reject(normalizeApiError(error));
    }
  );
}

