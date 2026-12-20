import { z } from "zod";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const createReviewSchema = z.object({
  orderId: z.string().regex(objectIdRegex, "Invalid order ID"),
  rating: z.coerce
    .number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5"),
  comment: z
    .string()
    .trim()
    .min(5, "Comment must be at least 5 characters")
    .max(1000, "Comment must be at most 1000 characters"),
});

export const sellerIdParamsSchema = z.object({
  sellerId: z.string().regex(objectIdRegex, "Invalid seller ID"),
});

export const listingIdParamsSchema = z.object({
  listingId: z.string().regex(objectIdRegex, "Invalid listing ID"),
});

export const listReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const testimonialsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(12).default(6),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type SellerIdParams = z.infer<typeof sellerIdParamsSchema>;
export type ListingIdParams = z.infer<typeof listingIdParamsSchema>;
export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;
export type TestimonialsQuery = z.infer<typeof testimonialsQuerySchema>;
