import { Router } from "express";
import { authenticate } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
} from "./notifications.controller.js";
import {
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
} from "./notifications.validation.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  validate({ query: listNotificationsQuerySchema }),
  listNotificationsController,
);

router.patch("/read-all", markAllNotificationsReadController);

router.patch(
  "/:id/read",
  validate({ params: notificationIdParamsSchema }),
  markNotificationReadController,
);

export const notificationsRouter = router;
