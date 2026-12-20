import { z } from "zod";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const categoryIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid category ID"),
});

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Category name must be at least 2 characters")
    .max(60, "Category name must be at most 60 characters"),
  description: z
    .string()
    .trim()
    .min(5, "Description must be at least 5 characters")
    .max(300, "Description must be at most 300 characters"),
  image: z
    .string()
    .trim()
    .url("Image must be a valid URL")
    .refine(
      (url) => url.startsWith("https://") || url.startsWith("http://"),
      "Image URL must use http or https",
    ),
  isActive: z.boolean().optional().default(true),
});

export const updateCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Category name must be at least 2 characters")
      .max(60, "Category name must be at most 60 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .min(5, "Description must be at least 5 characters")
      .max(300, "Description must be at most 300 characters")
      .optional(),
    image: z
      .string()
      .trim()
      .url("Image must be a valid URL")
      .refine(
        (url) => url.startsWith("https://") || url.startsWith("http://"),
        "Image URL must use http or https",
      )
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export type CategoryIdParams = z.infer<typeof categoryIdParamsSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
