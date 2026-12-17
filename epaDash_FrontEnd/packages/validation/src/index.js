import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email address"),
  password: z
    .string()
    .min(1, "Password is required")
    .min(6, "Password must be at least 6 characters"),
});

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .min(2, "Name must be at least 2 characters"),
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email address"),
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required")
    .min(10, "Enter a valid phone number (min 10 digits)"),
  password: z
    .string()
    .min(1, "Password is required")
    .min(6, "Password must be at least 6 characters"),
  role: z
    .enum(["customer", "rider", "business_owner", "merchant", "admin"])
    .default("customer"),
  businessName: z.string().optional(),
  vehicleType: z.string().optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email address"),
});

export const resetPasswordSchema = z
  .object({
    password: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string().min(6, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

export const productSchema = z.object({
  name: z.string().trim().min(2, "Product name must be at least 2 characters"),
  description: z.string().trim().min(5, "Description must be at least 5 characters"),
  price: z.coerce.number().positive("Price must be greater than 0"),
  category: z.string().trim().min(1, "Category is required"),
  isAvailable: z.boolean().default(true),
  stockQuantity: z.coerce.number().int().min(0, "Stock cannot be negative").optional(),
  prepTimeMinutes: z.coerce
    .number()
    .min(1, "Prep time must be at least 1 minute")
    .optional(),
});

export const menuItemSchema = productSchema;

export const inventoryUpdateSchema = z.object({
  isAvailable: z.boolean(),
  stockQuantity: z.coerce.number().int().min(0, "Stock cannot be negative").optional(),
});

export const orderCheckoutSchema = z.object({
  deliveryAddress: z.string().trim().min(5, "Delivery address is required"),
  customerPhone: z
    .string()
    .trim()
    .min(10, "Phone number is required for delivery contact"),
  paymentMethod: z.enum(["mobile_money", "cash_on_delivery", "card"]),
  notes: z.string().optional(),
});

export function validateWithZod(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  const errors = {};
  for (const issue of result.error.issues) {
    const path = issue.path.join(".");
    if (!errors[path]) {
      errors[path] = issue.message;
    }
  }
  return { success: false, errors };
}

export function getFieldError(errors, field) {
  return errors ? errors[field] : undefined;
}

/**
 * Prevents open redirects by ensuring redirect targets are safe same-origin relative paths.
 */
export function isSafeRedirectPath(path) {
  if (typeof path !== "string" || !path.startsWith("/")) return false;
  if (path.startsWith("//") || path.startsWith("/\\")) return false;
  return !/^\/[a-zA-Z]+:/.test(path);
}

export function getSafeRedirectPath(path, fallback = "/") {
  return isSafeRedirectPath(path) ? path : fallback;
}

