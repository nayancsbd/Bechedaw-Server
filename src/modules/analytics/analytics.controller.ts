import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  getAdminAnalytics,
  getSellerAnalytics,
  getUserAnalytics,
} from "./analytics.service.js";

export const getUserAnalyticsController = asyncHandler(async (req, res) => {
  const data = await getUserAnalytics(req.user!.id);
  sendSuccess(res, 200, "User analytics retrieved", data);
});

export const getSellerAnalyticsController = asyncHandler(async (req, res) => {
  const data = await getSellerAnalytics(req.user!.id);
  sendSuccess(res, 200, "Seller analytics retrieved", data);
});

export const getAdminAnalyticsController = asyncHandler(async (_req, res) => {
  const data = await getAdminAnalytics();
  sendSuccess(res, 200, "Admin analytics retrieved", data);
});
