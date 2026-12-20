import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  approveOrderRefundAdmin,
  deleteReviewAdmin,
  getOrderDetailAdmin,
  listOrdersAdmin,
  listReviewsAdmin,
  listTransactionsAdmin,
  rejectOrderRefundAdmin,
} from "./admin.service.js";
import type {
  AdminIdParams,
  AdminRefundApproveInput,
  AdminRefundRejectInput,
  ListAdminOrdersQuery,
  ListAdminReviewsQuery,
  ListAdminTransactionsQuery,
} from "./admin.validation.js";

export const listOrdersAdminController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListAdminOrdersQuery;
  const data = await listOrdersAdmin(query);
  sendSuccess(res, 200, "Admin orders retrieved", data);
});

export const getOrderDetailAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as AdminIdParams;
  const data = await getOrderDetailAdmin(id);
  sendSuccess(res, 200, "Admin order details retrieved", data);
});

export const approveOrderRefundAdminController = asyncHandler(
  async (req, res) => {
    const { id } = req.params as unknown as AdminIdParams;
    const input = (req.body ?? {}) as AdminRefundApproveInput;
    const data = await approveOrderRefundAdmin(req.user!.id, id, input);
    sendSuccess(
      res,
      200,
      data.alreadyRefunded ? "Order was already refunded" : "Order refunded",
      data,
    );
  },
);

export const rejectOrderRefundAdminController = asyncHandler(
  async (req, res) => {
    const { id } = req.params as unknown as AdminIdParams;
    const input = (req.body ?? {}) as AdminRefundRejectInput;
    const data = await rejectOrderRefundAdmin(req.user!.id, id, input);
    sendSuccess(res, 200, "Refund request rejected", data);
  },
);

export const listTransactionsAdminController = asyncHandler(
  async (req, res) => {
    const query = req.query as unknown as ListAdminTransactionsQuery;
    const data = await listTransactionsAdmin(query);
    sendSuccess(res, 200, "Transactions retrieved", data);
  },
);

export const listReviewsAdminController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListAdminReviewsQuery;
  const data = await listReviewsAdmin(query);
  sendSuccess(res, 200, "Admin reviews retrieved", data);
});

export const deleteReviewAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as AdminIdParams;
  const data = await deleteReviewAdmin(id);
  sendSuccess(res, 200, "Review deleted", data);
});
