import { z } from "zod";
import {
  ORDER_PAYMENT_STATUSES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
} from "../../types/domain.js";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const adminIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid ID"),
});

export const listAdminOrdersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(ORDER_PAYMENT_STATUSES).optional(),
  refundRequested: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  from: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  to: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const adminRefundApproveSchema = z
  .object({
    note: z.string().trim().max(300).optional(),
  })
  .optional()
  .default({});

export const adminRefundRejectSchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
  })
  .optional()
  .default({});

export const listAdminTransactionsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  status: z.enum(PAYMENT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const listAdminReviewsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type AdminIdParams = z.infer<typeof adminIdParamsSchema>;
export type ListAdminOrdersQuery = z.infer<typeof listAdminOrdersQuerySchema>;
export type AdminRefundApproveInput = z.infer<typeof adminRefundApproveSchema>;
export type AdminRefundRejectInput = z.infer<typeof adminRefundRejectSchema>;
export type ListAdminTransactionsQuery = z.infer<typeof listAdminTransactionsQuerySchema>;
export type ListAdminReviewsQuery = z.infer<typeof listAdminReviewsQuerySchema>;
