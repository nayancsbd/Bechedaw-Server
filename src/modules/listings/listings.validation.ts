import { z } from "zod";
import { LISTING_CONDITIONS, LISTING_STATUSES } from "../../types/domain.js";

const objectIdRegex = /^[a-f\d]{24}$/i;

const httpUrlSchema = z
  .string()
  .trim()
  .url("Each image must be a valid URL")
  .refine(
    (url) => url.startsWith("https://") || url.startsWith("http://"),
    "Image URL must use http or https",
  );

export const LISTING_SORT_OPTIONS = [
  "price_asc",
  "price_desc",
  "newest",
  "popular",
] as const;

export type ListingSortOption = (typeof LISTING_SORT_OPTIONS)[number];

export const listingIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid listing ID"),
});

const conditionParamSchema = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((val) => {
    if (!val) return undefined;
    const raw = Array.isArray(val) ? val : [val];
    const items = raw
      .flatMap((entry) => entry.split(","))
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.length > 0);
    return items.length > 0 ? items : undefined;
  })
  .refine(
    (items) =>
      items === undefined ||
      items.every((item) =>
        (LISTING_CONDITIONS as readonly string[]).includes(item),
      ),
    {
      message: `Invalid condition. Allowed values: ${LISTING_CONDITIONS.join(", ")}`,
    },
  );

export const listPublicListingsQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .max(120, "Search query is too long")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    category: z
      .string()
      .trim()
      .max(80)
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    minPrice: z.coerce.number().min(0, "minPrice must be >= 0").optional(),
    maxPrice: z.coerce.number().min(0, "maxPrice must be >= 0").optional(),
    condition: conditionParamSchema,
    location: z
      .string()
      .trim()
      .max(100)
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    sort: z.enum(LISTING_SORT_OPTIONS).optional().default("newest"),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    {
      message: "minPrice cannot be greater than maxPrice",
      path: ["minPrice"],
    },
  );

export const createListingSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters")
    .max(120, "Title must be at most 120 characters"),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters")
    .max(3000, "Description must be at most 3000 characters"),
  categoryId: z.string().regex(objectIdRegex, "Invalid category ID"),
  condition: z.enum(LISTING_CONDITIONS),
  price: z.coerce
    .number()
    .finite("Price must be a valid number")
    .positive("Price must be greater than 0")
    .max(100_000_000, "Price is too large"),
  location: z
    .string()
    .trim()
    .min(2, "Location must be at least 2 characters")
    .max(100, "Location must be at most 100 characters"),
  images: z
    .array(httpUrlSchema)
    .min(1, "At least 1 image URL is required")
    .max(6, "Maximum 6 image URLs allowed"),
});

export const updateListingSchema = createListingSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const listSellerListingsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  status: z.enum(LISTING_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const ADMIN_LISTING_SORT_OPTIONS = [
  "newest",
  "oldest",
  "price_asc",
  "price_desc",
  "popular",
] as const;

export type AdminListingSortOption = (typeof ADMIN_LISTING_SORT_OPTIONS)[number];

export const listAdminListingsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  status: z.enum(LISTING_STATUSES).optional(),
  category: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  seller: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  sort: z.enum(ADMIN_LISTING_SORT_OPTIONS).optional().default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const adminUpdateListingStatusSchema = z.object({
  status: z.enum(["approved", "rejected", "pending"]),
  reason: z
    .string()
    .trim()
    .max(300, "Reason must be at most 300 characters")
    .optional(),
});

export type ListingIdParams = z.infer<typeof listingIdParamsSchema>;
export type ListPublicListingsQuery = z.infer<
  typeof listPublicListingsQuerySchema
>;
export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
export type ListSellerListingsQuery = z.infer<
  typeof listSellerListingsQuerySchema
>;
export type ListAdminListingsQuery = z.infer<
  typeof listAdminListingsQuerySchema
>;
export type AdminUpdateListingStatusInput = z.infer<
  typeof adminUpdateListingStatusSchema
>;
