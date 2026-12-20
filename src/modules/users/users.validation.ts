import { z } from "zod";
import { USER_ROLES } from "../../types/domain.js";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const userIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid user ID"),
});

export const wishlistListingParamsSchema = z.object({
  listingId: z.string().regex(objectIdRegex, "Invalid listing ID"),
});

const optionalHttpUrl = z
  .string()
  .trim()
  .refine(
    (val) =>
      val === "" ||
      ((val.startsWith("https://") || val.startsWith("http://")) &&
        z.string().url().safeParse(val).success),
    "profileImage must be a valid http/https URL or empty string",
  );

// Strict schema: rejects role, sellerStatus, isBanned, email, wishlist, and any unknown key
export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name must be at most 80 characters")
      .optional(),
    profileImage: optionalHttpUrl.optional(),
    phone: z
      .string()
      .trim()
      .max(30, "Phone number is too long")
      .optional(),
    address: z
      .string()
      .trim()
      .max(300, "Address is too long")
      .optional(),
    businessName: z
      .string()
      .trim()
      .max(100, "Business name must be at most 100 characters")
      .optional(),
    businessDescription: z
      .string()
      .trim()
      .max(1000, "Business description must be at most 1000 characters")
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const listAdminUsersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  role: z.enum(USER_ROLES).optional(),
  isBanned: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type UserIdParams = z.infer<typeof userIdParamsSchema>;
export type WishlistListingParams = z.infer<typeof wishlistListingParamsSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ListAdminUsersQuery = z.infer<typeof listAdminUsersQuerySchema>;
