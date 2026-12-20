import { z } from "zod";
import { PAYMENT_STATUSES } from "../../types/domain.js";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const createCheckoutSchema = z.object({
  orderId: z.string().regex(objectIdRegex, "Invalid order ID"),
});

export const verifyPaymentQuerySchema = z.object({
  session_id: z
    .string()
    .trim()
    .min(1, "session_id query parameter is required")
    .max(255),
});

export const listPaymentsQuerySchema = z.object({
  status: z.enum(PAYMENT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type CreateCheckoutInput = z.infer<typeof createCheckoutSchema>;
export type VerifyPaymentQuery = z.infer<typeof verifyPaymentQuerySchema>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
