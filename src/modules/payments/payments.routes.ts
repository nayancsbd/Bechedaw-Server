import { Router } from "express";
import { authenticate, requireApprovedSeller } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  createCheckoutController,
  listMyPaymentsController,
  listSellerPaymentsController,
  verifyPaymentController,
} from "./payments.controller.js";
import {
  createCheckoutSchema,
  listPaymentsQuerySchema,
  verifyPaymentQuerySchema,
} from "./payments.validation.js";

const router = Router();
router.use(authenticate);

router.post(
  "/checkout",
  validate({ body: createCheckoutSchema }),
  createCheckoutController,
);

router.get(
  "/verify",
  validate({ query: verifyPaymentQuerySchema }),
  verifyPaymentController,
);

router.get(
  "/my",
  validate({ query: listPaymentsQuerySchema }),
  listMyPaymentsController,
);

const sellerRouter = Router();
sellerRouter.use(authenticate, requireApprovedSeller);

sellerRouter.get(
  "/",
  validate({ query: listPaymentsQuerySchema }),
  listSellerPaymentsController,
);

export const paymentsRouter = router;
export const sellerPaymentsRouter = sellerRouter;
