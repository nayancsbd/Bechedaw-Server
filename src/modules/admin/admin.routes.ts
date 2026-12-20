import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  approveOrderRefundAdminController,
  deleteReviewAdminController,
  getOrderDetailAdminController,
  listOrdersAdminController,
  listReviewsAdminController,
  listTransactionsAdminController,
  rejectOrderRefundAdminController,
} from "./admin.controller.js";
import {
  adminIdParamsSchema,
  adminRefundApproveSchema,
  adminRefundRejectSchema,
  listAdminOrdersQuerySchema,
  listAdminReviewsQuerySchema,
  listAdminTransactionsQuerySchema,
} from "./admin.validation.js";

const ordersRouter = Router();
ordersRouter.use(authenticate, authorize("admin"));
ordersRouter.get(
  "/",
  validate({ query: listAdminOrdersQuerySchema }),
  listOrdersAdminController,
);
ordersRouter.get(
  "/:id",
  validate({ params: adminIdParamsSchema }),
  getOrderDetailAdminController,
);
ordersRouter.patch(
  "/:id/refund",
  validate({ params: adminIdParamsSchema, body: adminRefundApproveSchema }),
  approveOrderRefundAdminController,
);
ordersRouter.patch(
  "/:id/refund-reject",
  validate({ params: adminIdParamsSchema, body: adminRefundRejectSchema }),
  rejectOrderRefundAdminController,
);

const transactionsRouter = Router();
transactionsRouter.use(authenticate, authorize("admin"));
transactionsRouter.get(
  "/",
  validate({ query: listAdminTransactionsQuerySchema }),
  listTransactionsAdminController,
);

const reviewsRouter = Router();
reviewsRouter.use(authenticate, authorize("admin"));
reviewsRouter.get(
  "/",
  validate({ query: listAdminReviewsQuerySchema }),
  listReviewsAdminController,
);
reviewsRouter.delete(
  "/:id",
  validate({ params: adminIdParamsSchema }),
  deleteReviewAdminController,
);

export const adminOrdersRouter = ordersRouter;
export const adminTransactionsRouter = transactionsRouter;
export const adminReviewsRouter = reviewsRouter;
