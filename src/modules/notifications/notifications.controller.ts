import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notifications.service.js";
import type {
  ListNotificationsQuery,
  NotificationIdParams,
} from "./notifications.validation.js";

export const listNotificationsController = asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const query = req.query as unknown as ListNotificationsQuery;

  const data = await listUserNotifications(userId, {
    page: query.page,
    limit: query.limit,
    unreadOnly: query.unreadOnly,
  });

  sendSuccess(res, 200, "Notifications retrieved", data);
});

export const markNotificationReadController = asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const { id } = req.params as unknown as NotificationIdParams;

  const notification = await markNotificationRead(userId, id);
  sendSuccess(res, 200, "Notification marked as read", notification);
});

export const markAllNotificationsReadController = asyncHandler(
  async (req, res) => {
    const userId = req.user!.id;
    const result = await markAllNotificationsRead(userId);
    sendSuccess(res, 200, "All notifications marked as read", result);
  },
);
