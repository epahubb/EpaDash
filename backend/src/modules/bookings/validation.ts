import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => !value.includes("\u0000"), "Text must not contain a null character.");
const integer = z.number().int().positive().max(2147483647);
export const uuid = z.uuid().transform((value) => value.toLowerCase());
export const reference = text(128);
export const address = z.strictObject({
  line1: text(255), locality: text(255),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
}).refine((value) => (value.latitude === undefined) === (value.longitude === undefined), "Coordinates must be supplied together.");
const parcel = z.strictObject({
  description: text(255), category: z.enum(["documents", "general", "fragile"]).default("general"),
  weightGrams: integer.optional(),
  dimensionsCm: z.strictObject({ length: integer, width: integer, height: integer }).optional(),
});
export const quoteInput = z.strictObject({ pickup: address, dropoff: address, parcel, businessId: uuid.optional() });
export const quoteSnapshot = quoteInput.extend({ distanceMetres: z.number().int().nonnegative() });
const contact = z.strictObject({ name: text(255), phone: z.string().trim().regex(/^\+[1-9][0-9]{6,14}$/) });
export const bookingInput = z.strictObject({
  quoteId: uuid, paymentMethod: z.enum(["online", "cash"]), businessId: uuid.optional(),
  sender: contact, recipient: contact, instructions: text(500).optional(),
});
export const updateInput = z.strictObject({
  sender: contact.optional(), recipient: contact.optional(), instructions: text(500).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, "Supply at least one field.");
export const pagination = z.strictObject({
  cursor: uuid.optional(),
  limit: z.string().regex(/^[0-9]+$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional().transform((value) => value ?? 25),
});
export const keyInput = z.string().min(1).max(128).regex(/^[!-~]+$/);
const minor = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const rateConfiguration = z.strictObject({
  baseFareMinor: minor, perKmMinor: minor, minimumFareMinor: minor,
  maxWeightGrams: integer, maxDimensionCm: integer, serviceLocalities: z.array(text(255)).min(1),
});

export type Address = z.infer<typeof address>;
export type QuoteInput = z.infer<typeof quoteInput>;
export type BookingInput = z.infer<typeof bookingInput>;
export type UpdateInput = z.infer<typeof updateInput>;
export type Pagination = z.infer<typeof pagination>;
