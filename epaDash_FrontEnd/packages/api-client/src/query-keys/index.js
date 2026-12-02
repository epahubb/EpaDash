/**
 * Centralized TanStack Query Key Factories (Section 9.1).
 * Prevents duplicated or inconsistent query keys across features.
 */

export const authKeys = {
  all: ["auth"],
  session: () => [...authKeys.all, "session"],
  profile: () => [...authKeys.all, "profile"],
};

export const customerKeys = {
  all: ["customers"],
  profile: () => [...customerKeys.all, "profile"],
  addresses: () => [...customerKeys.all, "addresses"],
};

export const businessKeys = {
  all: ["businesses"],
  list: (filters = {}) => [...businessKeys.all, "list", filters],
  detail: (id) => [...businessKeys.all, "detail", id],
  analytics: (id, range) => [...businessKeys.all, "analytics", id, range],
  inventory: (id) => [...businessKeys.all, "inventory", id],
};

export const productKeys = {
  all: ["products"],
  list: (filters = {}) => [...productKeys.all, "list", filters],
  byBusiness: (businessId) => [...productKeys.all, "business", businessId],
  detail: (id) => [...productKeys.all, "detail", id],
};

export const orderKeys = {
  all: ["orders"],
  list: (filters = {}) => [...orderKeys.all, "list", filters],
  detail: (id) => [...orderKeys.all, "detail", id],
  tracking: (id) => [...orderKeys.all, "tracking", id],
};

export const paymentKeys = {
  all: ["payments"],
  list: (filters = {}) => [...paymentKeys.all, "list", filters],
  detail: (id) => [...paymentKeys.all, "detail", id],
};

export const deliveryKeys = {
  all: ["deliveries"],
  available: () => [...deliveryKeys.all, "available"],
  list: (filters = {}) => [...deliveryKeys.all, "list", filters],
  detail: (id) => [...deliveryKeys.all, "detail", id],
};

export const riderKeys = {
  all: ["riders"],
  list: (filters = {}) => [...riderKeys.all, "list", filters],
  detail: (id) => [...riderKeys.all, "detail", id],
  earnings: (range) => [...riderKeys.all, "earnings", range],
};

export const adminKeys = {
  all: ["admin"],
  metrics: () => [...adminKeys.all, "metrics"],
  users: (filters = {}) => [...adminKeys.all, "users", filters],
  reports: (filters = {}) => [...adminKeys.all, "reports", filters],
};

