import { ObjectId, type Filter } from "mongodb";
import {
  getListingsCollection,
  getOrdersCollection,
  getPaymentsCollection,
  getReviewsCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import { getStripe } from "../../lib/stripe.js";
import {
  COLLECTIONS,
  type OrderDocument,
  type PaymentDocument,
  type ReviewDocument,
} from "../../types/domain.js";
import { createNotification } from "../notifications/notifications.service.js";
import { enrichOrders } from "../orders/orders.service.js";
import type {
  AdminRefundApproveInput,
  AdminRefundRejectInput,
  ListAdminOrdersQuery,
  ListAdminReviewsQuery,
  ListAdminTransactionsQuery,
} from "./admin.validation.js";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseEndOfDate(dateStr: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return new Date(`${dateStr}T23:59:59.999Z`);
  }
  return new Date(dateStr);
}

export async function listOrdersAdmin(query: ListAdminOrdersQuery) {
  const orders = getOrdersCollection();
  const users = getUsersCollection();
  const filter: Filter<OrderDocument> = {};

  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.refundRequested !== undefined) {
    filter.refundRequested = query.refundRequested;
  }

  if (query.from || query.to) {
    const createdAt: Record<string, Date> = {};
    if (query.from) createdAt.$gte = new Date(query.from);
    if (query.to) createdAt.$lte = parseEndOfDate(query.to);
    filter.createdAt = createdAt;
  }

  if (query.q) {
    const orConditions: Array<Filter<OrderDocument>> = [];
    if (ObjectId.isValid(query.q)) {
      orConditions.push({ _id: new ObjectId(query.q) });
    }
    const regex = new RegExp(escapeRegex(query.q), "i");
    orConditions.push({ listingTitle: regex });

    const matchedUsers = await users
      .find(
        { $or: [{ name: regex }, { email: regex }] },
        { projection: { _id: 1 } },
      )
      .toArray();
    if (matchedUsers.length > 0) {
      const userIds = matchedUsers.map((u) => u._id.toHexString());
      orConditions.push({ buyerId: { $in: userIds } });
      orConditions.push({ sellerId: { $in: userIds } });
    }

    filter.$or = orConditions;
  }

  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    orders
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    orders.countDocuments(filter),
  ]);

  const items = await enrichOrders(docs);
  return {
    items,
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getOrderDetailAdmin(orderId: string) {
  const orders = getOrdersCollection();
  const payments = getPaymentsCollection();

  const order = await orders.findOne({ _id: new ObjectId(orderId) });
  if (!order) {
    throw createHttpError.notFound("Order not found");
  }

  const [enrichedList, paymentDocs] = await Promise.all([
    enrichOrders([order]),
    payments.find({ orderId }).sort({ createdAt: -1 }).toArray(),
  ]);

  return {
    order: enrichedList[0]!,
    payments: paymentDocs.map((p) => ({
      id: p._id.toHexString(),
      orderId: p.orderId,
      transactionId: p.transactionId,
      amount: p.amount,
      method: p.method,
      status: p.status,
      gatewayResponse: p.gatewayResponse ?? {},
      createdAt: p.createdAt,
    })),
  };
}

export async function approveOrderRefundAdmin(
  adminId: string,
  orderId: string,
  input: AdminRefundApproveInput,
) {
  const orders = getOrdersCollection();
  const payments = getPaymentsCollection();
  const listings = getListingsCollection();
  const _id = new ObjectId(orderId);

  const order = await orders.findOne({ _id });
  if (!order) {
    throw createHttpError.notFound("Order not found");
  }

  if (order.status === "refunded" && order.paymentStatus === "refunded") {
    const refundedPayment = await payments.findOne({
      orderId,
      status: "refunded",
    });
    const [enriched] = await enrichOrders([order]);
    return {
      alreadyRefunded: true,
      order: enriched!,
      payment: refundedPayment
        ? {
            id: refundedPayment._id.toHexString(),
            transactionId: refundedPayment.transactionId,
            status: refundedPayment.status,
            amount: refundedPayment.amount,
          }
        : null,
    };
  }

  if (order.paymentStatus !== "paid") {
    throw createHttpError.conflict("Only paid orders can be refunded");
  }

  const paidPayment = await payments.findOne({ orderId, status: "paid" });
  if (!paidPayment) {
    throw createHttpError.conflict("No paid payment record found for this order");
  }

  const paymentIntentId = paidPayment.gatewayResponse?.paymentIntentId;
  if (typeof paymentIntentId !== "string" || paymentIntentId.length === 0) {
    throw createHttpError.conflict(
      "Payment record is missing a Stripe payment intent ID",
    );
  }

  const stripe = getStripe();
  let refundId: string | null = null;
  try {
    const refund = await stripe.refunds.create({
      payment_intent: paymentIntentId,
      reason: "requested_by_customer",
    });
    refundId = refund.id;
  } catch (err) {
    const stripeCode =
      err && typeof err === "object" && "code" in err
        ? (err as { code?: string }).code
        : undefined;
    if (stripeCode !== "charge_already_refunded") {
      throw createHttpError.badRequest(
        err instanceof Error ? `Stripe refund failed: ${err.message}` : "Stripe refund failed",
      );
    }
  }

  const now = new Date();
  await Promise.all([
    payments.updateOne(
      { _id: paidPayment._id },
      {
        $set: {
          status: "refunded",
          "gatewayResponse.refundId": refundId,
          "gatewayResponse.refundedBy": adminId,
          "gatewayResponse.refundedAt": now.toISOString(),
        },
      },
    ),
    orders.updateOne(
      { _id },
      {
        $set: {
          status: "refunded",
          paymentStatus: "refunded",
          refundRequested: false,
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: "refunded",
            at: now,
            changedBy: adminId,
            ...(input.note ? { note: input.note } : {}),
          },
        },
      },
    ),
    ObjectId.isValid(order.listingId)
      ? listings.updateOne(
          {
            _id: new ObjectId(order.listingId),
            status: "sold",
            isDeleted: { $ne: true },
          },
          {
            $set: {
              status: "approved",
              updatedAt: now,
            },
          },
        )
      : Promise.resolve(),
  ]);

  await Promise.all([
    createNotification(order.buyerId, {
      type: "order_refunded",
      title: "Refund Approved",
      message: `Your refund for "${order.listingTitle}" (${paidPayment.transactionId}) has been processed.`,
      link: `/dashboard/user/orders/${orderId}`,
    }),
    createNotification(order.sellerId, {
      type: "order_refunded",
      title: "Order Refunded",
      message: `Order for "${order.listingTitle}" was refunded by an administrator and the listing is live again.`,
      link: "/dashboard/seller/sales",
    }),
  ]);

  const updatedOrder = await orders.findOne({ _id });
  const updatedPayment = await payments.findOne({ _id: paidPayment._id });
  const [enriched] = await enrichOrders([updatedOrder!]);

  return {
    alreadyRefunded: false,
    order: enriched!,
    payment: updatedPayment
      ? {
          id: updatedPayment._id.toHexString(),
          transactionId: updatedPayment.transactionId,
          status: updatedPayment.status,
          amount: updatedPayment.amount,
          refundId,
        }
      : null,
  };
}

export async function rejectOrderRefundAdmin(
  adminId: string,
  orderId: string,
  input: AdminRefundRejectInput,
) {
  const orders = getOrdersCollection();
  const _id = new ObjectId(orderId);

  const order = await orders.findOne({ _id });
  if (!order) {
    throw createHttpError.notFound("Order not found");
  }

  if (!order.refundRequested) {
    throw createHttpError.conflict(
      "This order does not have a pending refund request",
    );
  }

  const now = new Date();
  const note = input.reason
    ? `Refund request rejected: ${input.reason}`
    : "Refund request rejected by administrator";

  await orders.updateOne(
    { _id },
    {
      $set: {
        refundRequested: false,
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: order.status,
          at: now,
          changedBy: adminId,
          note,
        },
      },
    },
  );

  await createNotification(order.buyerId, {
    type: "refund_rejected",
    title: "Refund Request Rejected",
    message: `Your refund request for "${order.listingTitle}" was rejected.${
      input.reason ? ` Reason: ${input.reason}` : ""
    }`,
    link: `/dashboard/user/orders/${orderId}`,
  });

  const updated = await orders.findOne({ _id });
  const [enriched] = await enrichOrders([updated!]);
  return enriched!;
}

interface TransactionSummaryRow {
  _id: PaymentDocument["status"];
  count: number;
  totalAmount: number;
}

interface AggregatedTransactionRow {
  _id: ObjectId;
  orderId: string;
  transactionId: string;
  amount: number;
  method: string;
  status: PaymentDocument["status"];
  createdAt: Date;
  buyer?: { id: string; name: string; email: string } | null;
  seller?: { id: string; name: string; email: string } | null;
}

export async function listTransactionsAdmin(query: ListAdminTransactionsQuery) {
  const payments = getPaymentsCollection();
  const filter: Filter<PaymentDocument> = {};

  if (query.status) filter.status = query.status;
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ transactionId: regex }, { orderId: regex }];
  }

  const skip = (query.page - 1) * query.limit;

  const [rows, total, summaryRows] = await Promise.all([
    payments
      .aggregate<AggregatedTransactionRow>([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: query.limit },
        {
          $addFields: {
            orderObjId: {
              $convert: { input: "$orderId", to: "objectId", onError: null, onNull: null },
            },
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.ORDERS,
            localField: "orderObjId",
            foreignField: "_id",
            as: "orderDoc",
          },
        },
        { $unwind: { path: "$orderDoc", preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            buyerObjId: {
              $convert: { input: "$orderDoc.buyerId", to: "objectId", onError: null, onNull: null },
            },
            sellerObjId: {
              $convert: { input: "$orderDoc.sellerId", to: "objectId", onError: null, onNull: null },
            },
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.USERS,
            localField: "buyerObjId",
            foreignField: "_id",
            as: "buyerDoc",
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.USERS,
            localField: "sellerObjId",
            foreignField: "_id",
            as: "sellerDoc",
          },
        },
        {
          $project: {
            orderId: 1,
            transactionId: 1,
            amount: 1,
            method: 1,
            status: 1,
            createdAt: 1,
            buyer: {
              $cond: [
                { $gt: [{ $size: "$buyerDoc" }, 0] },
                {
                  id: "$orderDoc.buyerId",
                  name: { $arrayElemAt: ["$buyerDoc.name", 0] },
                  email: { $arrayElemAt: ["$buyerDoc.email", 0] },
                },
                null,
              ],
            },
            seller: {
              $cond: [
                { $gt: [{ $size: "$sellerDoc" }, 0] },
                {
                  id: "$orderDoc.sellerId",
                  name: { $arrayElemAt: ["$sellerDoc.name", 0] },
                  email: { $arrayElemAt: ["$sellerDoc.email", 0] },
                },
                null,
              ],
            },
          },
        },
      ])
      .toArray(),
    payments.countDocuments(filter),
    payments
      .aggregate<TransactionSummaryRow>([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            totalAmount: { $sum: "$amount" },
          },
        },
      ])
      .toArray(),
  ]);

  const byStatus = new Map(summaryRows.map((r) => [r._id, r]));
  const summary = {
    totalRevenue: byStatus.get("paid")?.totalAmount ?? 0,
    totalRefunded: byStatus.get("refunded")?.totalAmount ?? 0,
    paidCount: byStatus.get("paid")?.count ?? 0,
    refundedCount: byStatus.get("refunded")?.count ?? 0,
    pendingCount: byStatus.get("pending")?.count ?? 0,
    failedCount: byStatus.get("failed")?.count ?? 0,
  };

  return {
    items: rows.map((r) => ({
      id: r._id.toHexString(),
      orderId: r.orderId,
      transactionId: r.transactionId,
      amount: r.amount,
      method: r.method,
      status: r.status,
      buyer: r.buyer ?? null,
      seller: r.seller ?? null,
      createdAt: r.createdAt,
    })),
    summary,
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function listReviewsAdmin(query: ListAdminReviewsQuery) {
  const reviews = getReviewsCollection();
  const users = getUsersCollection();
  const listings = getListingsCollection();
  const filter: Filter<ReviewDocument> = {};

  if (query.rating !== undefined) filter.rating = query.rating;
  if (query.q) {
    filter.comment = new RegExp(escapeRegex(query.q), "i");
  }

  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    reviews.countDocuments(filter),
  ]);

  const userIds = Array.from(
    new Set(
      docs
        .flatMap((d) => [d.reviewerId, d.sellerId])
        .filter((id) => ObjectId.isValid(id)),
    ),
  );
  const listingIds = Array.from(
    new Set(docs.map((d) => d.listingId).filter((id) => ObjectId.isValid(id))),
  );

  const [userDocs, listingDocs] = await Promise.all([
    userIds.length > 0
      ? users
          .find(
            { _id: { $in: userIds.map((id) => new ObjectId(id)) } },
            { projection: { _id: 1, name: 1, email: 1, businessName: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    listingIds.length > 0
      ? listings
          .find(
            { _id: { $in: listingIds.map((id) => new ObjectId(id)) } },
            { projection: { _id: 1, title: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u]));
  const listingMap = new Map(listingDocs.map((l) => [l._id.toHexString(), l.title]));

  return {
    items: docs.map((d) => {
      const reviewer = userMap.get(d.reviewerId);
      const seller = userMap.get(d.sellerId);
      return {
        id: d._id.toHexString(),
        orderId: d.orderId,
        listingId: d.listingId,
        listingTitle: listingMap.get(d.listingId) ?? "Marketplace Item",
        rating: d.rating,
        comment: d.comment,
        reviewer: reviewer
          ? { id: d.reviewerId, name: reviewer.name, email: reviewer.email }
          : null,
        seller: seller
          ? {
              id: d.sellerId,
              name: seller.name,
              email: seller.email,
              businessName: seller.businessName ?? "",
            }
          : null,
        createdAt: d.createdAt,
      };
    }),
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function deleteReviewAdmin(reviewId: string) {
  const reviews = getReviewsCollection();
  const result = await reviews.deleteOne({ _id: new ObjectId(reviewId) });
  if (result.deletedCount === 0) {
    throw createHttpError.notFound("Review not found");
  }
  return { deletedId: reviewId };
}
