import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  cancelOrderByBuyer,
  createOrder,
  deliverOrderByBuyer,
  getOrderByIdAuthorized,
  listOrdersByFilter,
  requestRefundByBuyer,
  shipOrderBySeller,
} from "./orders.service.js";
import type {
  CreateOrderInput,
  ListOrdersQuery,
  OrderIdParams,
  RefundRequestInput,
} from "./orders.validation.js";

export const createOrderController = asyncHandler(async (req, res) => {
  const input = req.body as CreateOrderInput;
  const { order, reused } = await createOrder(req.user!, input);
  sendSuccess(
    res,
    reused ? 200 : 201,
    reused ? "Existing pending order retrieved" : "Order created",
    order,
  );
});

export const listMyOrdersController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListOrdersQuery;
  const data = await listOrdersByFilter({ buyerId: req.user!.id }, query);
  sendSuccess(res, 200, "Orders retrieved", data);
});

export const listSellerOrdersController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListOrdersQuery;
  const data = await listOrdersByFilter({ sellerId: req.user!.id }, query);
  sendSuccess(res, 200, "Seller sales retrieved", data);
});

export const getOrderByIdController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as OrderIdParams;
  const data = await getOrderByIdAuthorized(req.user!, id);
  sendSuccess(res, 200, "Order retrieved", data);
});

export const cancelOrderController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as OrderIdParams;
  const data = await cancelOrderByBuyer(req.user!, id);
  sendSuccess(res, 200, "Order cancelled", data);
});

export const shipOrderController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as OrderIdParams;
  const data = await shipOrderBySeller(req.user!, id);
  sendSuccess(res, 200, "Order marked as shipped", data);
});

export const deliverOrderController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as OrderIdParams;
  const data = await deliverOrderByBuyer(req.user!, id);
  sendSuccess(res, 200, "Order marked as delivered", data);
});

export const refundRequestController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as OrderIdParams;
  const input = req.body as RefundRequestInput;
  const data = await requestRefundByBuyer(req.user!, id, input);
  sendSuccess(res, 200, "Refund request submitted", data);
});
