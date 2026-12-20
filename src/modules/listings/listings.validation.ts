import { z } from "zod";
import { LISTING_CONDITIONS } from "../../types/domain.js";

const objectIdRegex = /^[a-f\d]{24}$/i;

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

export type ListingIdParams = z.infer<typeof listingIdParamsSchema>;
export type ListPublicListingsQuery = z.infer<
  typeof listPublicListingsQuerySchema
>;
