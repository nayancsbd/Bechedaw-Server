import { Router } from "express";
import {
  authenticate,
  authorize,
  requireApprovedSeller,
} from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  cancelOrderController,
  createOrderController,
  deliverOrderController,
  getOrderByIdController,
  listMyOrdersController,
  listSellerOrdersController,
  refundRequestController,
  shipOrderController,
} from "./orders.controller.js";
import {
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamsSchema,
  refundRequestSchema,
} from "./orders.validation.js";

// User/buyer/order routes: mounted at /api/orders
const router = Router();
router.use(authenticate);

router.post(
  "/",
  authorize("user", "seller"),
  validate({ body: createOrderSchema }),
  createOrderController,
);

// Static route MUST come before /:id
router.get(
  "/my",
  validate({ query: listOrdersQuerySchema }),
  listMyOrdersController,
);

router.get(
  "/:id",
  validate({ params: orderIdParamsSchema }),
  getOrderByIdController,
);

router.patch(
  "/:id/cancel",
  validate({ params: orderIdParamsSchema }),
  cancelOrderController,
);

router.patch(
  "/:id/ship",
  validate({ params: orderIdParamsSchema }),
  shipOrderController,
);

router.patch(
  "/:id/deliver",
  validate({ params: orderIdParamsSchema }),
  deliverOrderController,
);

router.post(
  "/:id/refund-request",
  validate({ params: orderIdParamsSchema, body: refundRequestSchema }),
  refundRequestController,
);

// Seller sales routes: mounted at /api/seller/orders
const sellerRouter = Router();
sellerRouter.use(authenticate, requireApprovedSeller);

sellerRouter.get(
  "/",
  validate({ query: listOrdersQuerySchema }),
  listSellerOrdersController,
);

export const ordersRouter = router;
export const sellerOrdersRouter = sellerRouter;
