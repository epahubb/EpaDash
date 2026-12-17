export * from "./auth.js";
export * from "./customers.js";
export * from "./businesses.js";
export * from "./products.js";
export * from "./orders.js";
export * from "./payments.js";
export * from "./deliveries.js";
export * from "./riders.js";
export * from "./administration.js";
export * from "./health.js";

export const API_ENDPOINTS = {
  HEALTH: "/health",
  TEST: {
    ECHO: "/test/echo",
    PROTECTED: "/test/protected",
    ERROR: "/test/error",
    LATENCY: "/test/latency",
  },
  AUTH: {
    LOGIN: "/auth/login",
    REGISTER: "/auth/register",
    REFRESH: "/auth/refresh",
    LOGOUT: "/auth/logout",
    ME: "/auth/me",
    FORGOT_PASSWORD: "/auth/forgot-password",
    RESET_PASSWORD: "/auth/reset-password",
  },
  ORDERS: {
    LIST: "/orders",
    CREATE: "/orders",
    DETAIL: (id) => `/orders/${id}`,
    STATUS: (id) => `/orders/${id}/status`,
    CANCEL: (id) => `/orders/${id}/cancel`,
    TRACKING: (id) => `/orders/${id}/tracking`,
  },
  BUSINESSES: {
    LIST: "/businesses",
    DETAIL: (id) => `/businesses/${id}`,
    PRODUCTS: (id) => `/businesses/${id}/products`,
    INVENTORY: (id) => `/businesses/${id}/inventory`,
    ANALYTICS: (id) => `/businesses/${id}/analytics`,
  },
  MERCHANTS: {
    LIST: "/merchants",
    DETAIL: (id) => `/merchants/${id}`,
    MENU: (id) => `/merchants/${id}/menu`,
    UPDATE_ITEM: (merchantId, itemId) => `/merchants/${merchantId}/menu/${itemId}`,
  },
  PRODUCTS: {
    LIST: "/products",
    DETAIL: (id) => `/products/${id}`,
  },
  PAYMENTS: {
    LIST: "/payments",
    DETAIL: (id) => `/payments/${id}`,
    INITIATE: "/payments/initiate",
    VERIFY: (ref) => `/payments/verify/${ref}`,
  },
  RIDERS: {
    LIST: "/riders",
    DETAIL: (id) => `/riders/${id}`,
    AVAILABLE_DELIVERIES: "/riders/deliveries/available",
    ACCEPT_DELIVERY: (id) => `/riders/deliveries/${id}/accept`,
    UPDATE_LOCATION: "/riders/location",
    TOGGLE_STATUS: "/riders/status",
    EARNINGS: "/riders/earnings",
  },
  ADMIN: {
    METRICS: "/admin/metrics",
    USERS: "/admin/users",
    UPDATE_USER: (id) => `/admin/users/${id}`,
    MERCHANT_APPROVALS: "/admin/merchants/approvals",
    BUSINESS_APPROVALS: "/admin/businesses/approvals",
    REPORTS: "/admin/reports",
    SYSTEM_CONFIG: "/admin/config",
  },
};

