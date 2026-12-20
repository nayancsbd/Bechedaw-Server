import { ObjectId, type WithId } from "mongodb";
import { getNotificationsCollection } from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import type { NotificationDocument } from "../../types/domain.js";

export interface CreateNotificationInput {
  type: string;
  title: string;
  message: string;
  link?: string;
}

export interface NotificationDTO {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  createdAt: Date;
}

function toNotificationDTO(doc: WithId<NotificationDocument>): NotificationDTO {
  return {
    id: doc._id.toHexString(),
    userId: doc.userId,
    type: doc.type,
    title: doc.title,
    message: doc.message,
    ...(doc.link ? { link: doc.link } : {}),
    isRead: doc.isRead,
    createdAt: doc.createdAt,
  };
}

export async function createNotification(
  userId: string,
  input: CreateNotificationInput,
): Promise<NotificationDTO> {
  const collection = getNotificationsCollection();
  const doc: NotificationDocument = {
    userId,
    type: input.type,
    title: input.title,
    message: input.message,
    ...(input.link ? { link: input.link } : {}),
    isRead: false,
    createdAt: new Date(),
  };

  const result = await collection.insertOne(doc);
  return {
    id: result.insertedId.toHexString(),
    ...doc,
  };
}

export async function listUserNotifications(
  userId: string,
  options: { page: number; limit: number; unreadOnly?: boolean },
) {
  const collection = getNotificationsCollection();
  const filter: Record<string, unknown> = { userId };
  if (options.unreadOnly) {
    filter.isRead = false;
  }

  const skip = (options.page - 1) * options.limit;

  const [docs, total, unreadCount] = await Promise.all([
    collection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(options.limit)
      .toArray(),
    collection.countDocuments(filter),
    collection.countDocuments({ userId, isRead: false }),
  ]);

  return {
    items: docs.map(toNotificationDTO),
    unreadCount,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<NotificationDTO> {
  const collection = getNotificationsCollection();
  const _id = new ObjectId(notificationId);

  const existing = await collection.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Notification not found");
  }

  if (existing.userId !== userId) {
    throw createHttpError.forbidden(
      "You do not have permission to modify this notification",
    );
  }

  if (!existing.isRead) {
    await collection.updateOne({ _id }, { $set: { isRead: true } });
    existing.isRead = true;
  }

  return toNotificationDTO(existing);
}

export async function markAllNotificationsRead(
  userId: string,
): Promise<{ modifiedCount: number }> {
  const collection = getNotificationsCollection();
  const result = await collection.updateMany(
    { userId, isRead: false },
    { $set: { isRead: true } },
  );
  return { modifiedCount: result.modifiedCount };
}
