import { Router } from "express";
import {
  authenticate,
  authorize,
  requireApprovedSeller,
} from "../../middleware/auth.js";
import {
  getAdminAnalyticsController,
  getSellerAnalyticsController,
  getUserAnalyticsController,
} from "./analytics.controller.js";

const userRouter = Router();
userRouter.use(authenticate);
userRouter.get("/", getUserAnalyticsController);

const sellerRouter = Router();
sellerRouter.use(authenticate, requireApprovedSeller);
sellerRouter.get("/", getSellerAnalyticsController);

const adminRouter = Router();
adminRouter.use(authenticate, authorize("admin"));
adminRouter.get("/", getAdminAnalyticsController);

export const userAnalyticsRouter = userRouter;
export const sellerAnalyticsRouter = sellerRouter;
export const adminAnalyticsRouter = adminRouter;
