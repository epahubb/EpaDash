export type UserRole =
  | "admin"
  | "business_owner"
  | "business_staff"
  | "merchant"
  | "rider"
  | "customer";

export type SessionStatus = "unknown" | "authenticated" | "unauthenticated";

export interface User {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email: string;
  phone?: string;
  role: UserRole;
  permissions?: string[];
  status?: "active" | "inactive" | "suspended";
  avatarUrl?: string | null;
  businessName?: string;
  vehicleType?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Business {
  id: string;
  userId: string;
  businessName: string;
  description?: string;
  category?: string;
  address?: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  status: "active" | "inactive" | "pending_verification" | "suspended";
  isOpen: boolean;
  averageRating?: number;
  totalReviews?: number;
  deliveryFee?: number;
  minOrderAmount?: number;
  estimatedDeliveryTime?: string;
  createdAt?: string;
}

export type Merchant = Business;

export interface Product {
  id: string;
  businessId: string;
  name: string;
  description?: string;
  price: number;
  category: string;
  imageUrl?: string | null;
  isAvailable: boolean;
  stockQuantity?: number;
  prepTimeMinutes?: number | null;
  tags?: string[];
  createdAt?: string;
}

export type MenuItem = Product;

export interface OrderItem {
  productId?: string;
  menuItemId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  notes?: string | null;
}

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready_for_pickup"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "rejected";

export interface Order {
  id: string;
  customerId: string;
  businessId?: string;
  merchantId?: string;
  riderId?: string | null;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  paymentMethod: "mobile_money" | "cash_on_delivery" | "card";
  paymentStatus: "pending" | "paid" | "failed" | "refunded";
  deliveryAddress: string;
  customerPhone: string;
  notes?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface Rider {
  id: string;
  userId: string;
  vehicleType: string;
  vehiclePlate?: string;
  onlineStatus: "online" | "offline" | "busy";
  status: "active" | "inactive" | "suspended" | "pending_verification";
  averageRating?: number;
  totalDeliveries?: number;
  totalEarnings?: number;
  currentLocation?: string | null;
  createdAt?: string;
}

export interface Delivery {
  id: string;
  orderId: string;
  riderId: string;
  status: "assigned" | "picked_up" | "in_transit" | "delivered" | "failed";
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  distance?: number | null;
  fee: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

export interface ApiErrorShape {
  status: number | null;
  code: string;
  message: string;
  fieldErrors?: Record<string, string[]>;
  errors?: Record<string, string | string[]>;
}

export const USER_ROLES: {
  readonly ADMIN: "admin";
  readonly BUSINESS_OWNER: "business_owner";
  readonly BUSINESS_STAFF: "business_staff";
  readonly MERCHANT: "merchant";
  readonly RIDER: "rider";
  readonly CUSTOMER: "customer";
};

export const BUSINESS_ROLES: UserRole[];

export const SESSION_STATUSES: {
  readonly UNKNOWN: "unknown";
  readonly AUTHENTICATED: "authenticated";
  readonly UNAUTHENTICATED: "unauthenticated";
};

export const ORDER_STATUSES: Record<string, OrderStatus>;
export const PAYMENT_METHODS: Record<string, string>;
export const PAYMENT_STATUSES: Record<string, string>;
export const RIDER_STATUSES: Record<string, string>;
export const DELIVERY_STATUSES: Record<string, string>;

