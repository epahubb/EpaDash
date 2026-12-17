/**
 * EpaDash Shared Domain Constants & Types
 * Role names and domain primitives align with the Technical Architecture proposal.
 * Backend-confirmed schemas override provisional labels where specified.
 */

export const USER_ROLES = {
  ADMIN: "admin",
  BUSINESS_OWNER: "business_owner",
  BUSINESS_STAFF: "business_staff",
  MERCHANT: "merchant",
  RIDER: "rider",
  CUSTOMER: "customer",
};

export const BUSINESS_ROLES = [
  USER_ROLES.BUSINESS_OWNER,
  USER_ROLES.BUSINESS_STAFF,
  USER_ROLES.MERCHANT,
];

export const SESSION_STATUSES = {
  UNKNOWN: "unknown",
  AUTHENTICATED: "authenticated",
  UNAUTHENTICATED: "unauthenticated",
};

export const ORDER_STATUSES = {
  PENDING: "pending",
  CONFIRMED: "confirmed",
  PREPARING: "preparing",
  READY_FOR_PICKUP: "ready_for_pickup",
  OUT_FOR_DELIVERY: "out_for_delivery",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
  REJECTED: "rejected",
};

export const PAYMENT_METHODS = {
  MOBILE_MONEY: "mobile_money",
  CASH_ON_DELIVERY: "cash_on_delivery",
  CARD: "card",
};

export const PAYMENT_STATUSES = {
  PENDING: "pending",
  PAID: "paid",
  FAILED: "failed",
  REFUNDED: "refunded",
};

export const RIDER_STATUSES = {
  ONLINE: "online",
  OFFLINE: "offline",
  BUSY: "busy",
};

export const DELIVERY_STATUSES = {
  ASSIGNED: "assigned",
  PICKED_UP: "picked_up",
  IN_TRANSIT: "in_transit",
  DELIVERED: "delivered",
  FAILED: "failed",
};

