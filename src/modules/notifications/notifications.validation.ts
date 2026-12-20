import { z } from "zod";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const notificationIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid notification ID"),
});

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export type NotificationIdParams = z.infer<typeof notificationIdParamsSchema>;
export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;
