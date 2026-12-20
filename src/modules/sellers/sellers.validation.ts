import { z } from "zod";
import { SELLER_STATUSES } from "../../types/domain.js";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const sellerIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid ID"),
});

export const createSellerApplicationSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(100, "Business name must be at most 100 characters"),
  businessDescription: z
    .string()
    .trim()
    .min(10, "Business description must be at least 10 characters")
    .max(1000, "Business description must be at most 1000 characters"),
  nidOrDocument: z
    .string()
    .trim()
    .url("Document must be a valid URL")
    .refine(
      (url) => url.startsWith("https://") || url.startsWith("http://"),
      "Document URL must use http or https",
    ),
});

export const listAdminSellersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  sellerStatus: z.enum(SELLER_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const listSellerApplicationsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  status: z.enum(SELLER_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const rejectSellerApplicationSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .max(300, "Reason must be at most 300 characters")
      .optional(),
  })
  .optional()
  .default({});

export const suspendSellerSchema = z
  .object({
    ban: z.boolean().optional().default(false),
    reason: z
      .string()
      .trim()
      .max(300, "Reason must be at most 300 characters")
      .optional(),
  })
  .optional()
  .default({ ban: false });

export type SellerIdParams = z.infer<typeof sellerIdParamsSchema>;
export type CreateSellerApplicationInput = z.infer<
  typeof createSellerApplicationSchema
>;
export type ListAdminSellersQuery = z.infer<typeof listAdminSellersQuerySchema>;
export type ListSellerApplicationsQuery = z.infer<
  typeof listSellerApplicationsQuerySchema
>;
export type RejectSellerApplicationInput = z.infer<
  typeof rejectSellerApplicationSchema
>;
export type SuspendSellerInput = z.infer<typeof suspendSellerSchema>;
