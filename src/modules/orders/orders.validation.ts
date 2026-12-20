import { z } from "zod";
import { ORDER_PAYMENT_STATUSES, ORDER_STATUSES } from "../../types/domain.js";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const orderIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid order ID"),
});

export const shippingAddressSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(100, "Full name is too long"),
  phone: z
    .string()
    .trim()
    .min(6, "Phone number must be at least 6 characters")
    .max(30, "Phone number is too long"),
  address: z
    .string()
    .trim()
    .min(5, "Address must be at least 5 characters")
    .max(300, "Address is too long"),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(80, "City is too long"),
  postalCode: z
    .string()
    .trim()
    .min(3, "Postal code must be at least 3 characters")
    .max(20, "Postal code is too long"),
});

export const createOrderSchema = z.object({
  listingId: z.string().regex(objectIdRegex, "Invalid listing ID"),
  shippingAddress: shippingAddressSchema,
});

export const listOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(ORDER_PAYMENT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const refundRequestSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Refund reason must be at least 10 characters")
    .max(500, "Refund reason must be at most 500 characters"),
});

export type OrderIdParams = z.infer<typeof orderIdParamsSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
export type RefundRequestInput = z.infer<typeof refundRequestSchema>;
