import { ObjectId, type Filter, type WithId } from "mongodb";
import {
  getListingsCollection,
  getOrdersCollection,
  getReviewsCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import type { OrderDocument, ShippingAddress } from "../../types/domain.js";
import type { AuthUser } from "../../types/express.js";
import { createNotification } from "../notifications/notifications.service.js";
import type {
  CreateOrderInput,
  ListOrdersQuery,
  RefundRequestInput,
} from "./orders.validation.js";

export interface OrderDTO {
  id: string;
  buyerId: string;
  sellerId: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  listingPrice: number;
  amount: number;
  status: OrderDocument["status"];
  paymentStatus: OrderDocument["paymentStatus"];
  shippingAddress: ShippingAddress;
  statusHistory: OrderDocument["statusHistory"];
  refundRequested: boolean;
  refundReason?: string;
  buyer?: { id: string; name: string; email: string } | null;
  seller?: { id: string; name: string; businessName: string } | null;
  hasReview?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function toOrderDTO(doc: WithId<OrderDocument>): OrderDTO {
  return {
    id: doc._id.toHexString(),
    buyerId: doc.buyerId,
    sellerId: doc.sellerId,
    listingId: doc.listingId,
    listingTitle: doc.listingTitle,
    listingImage: doc.listingImage,
    listingPrice: doc.listingPrice,
    amount: doc.amount,
    status: doc.status,
    paymentStatus: doc.paymentStatus,
    shippingAddress: doc.shippingAddress,
    statusHistory: doc.statusHistory ?? [],
    refundRequested: Boolean(doc.refundRequested),
    ...(doc.refundReason ? { refundReason: doc.refundReason } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function enrichOrders(
  docs: Array<WithId<OrderDocument>>,
): Promise<OrderDTO[]> {
  if (docs.length === 0) return [];

  const userIds = Array.from(
    new Set(
      docs
        .flatMap((d) => [d.buyerId, d.sellerId])
        .filter((id) => ObjectId.isValid(id)),
    ),
  );
  const orderIds = docs.map((d) => d._id.toHexString());

  const users = getUsersCollection();
  const reviews = getReviewsCollection();

  const [userDocs, reviewDocs] = await Promise.all([
    userIds.length > 0
      ? users
          .find(
            { _id: { $in: userIds.map((id) => new ObjectId(id)) } },
            { projection: { _id: 1, name: 1, email: 1, businessName: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    reviews
      .find(
        { orderId: { $in: orderIds } },
        { projection: { orderId: 1 } },
      )
      .toArray(),
  ]);

  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u]));
  const reviewedOrderIds = new Set(reviewDocs.map((r) => r.orderId));

  return docs.map((doc) => {
    const buyerDoc = userMap.get(doc.buyerId);
    const sellerDoc = userMap.get(doc.sellerId);
    const id = doc._id.toHexString();
    return {
      ...toOrderDTO(doc),
      buyer: buyerDoc
        ? { id: doc.buyerId, name: buyerDoc.name, email: buyerDoc.email }
        : null,
      seller: sellerDoc
        ? {
            id: doc.sellerId,
            name: sellerDoc.name,
            businessName: sellerDoc.businessName ?? "",
          }
        : null,
      hasReview: reviewedOrderIds.has(id),
    };
  });
}

export async function createOrder(
  buyer: AuthUser,
  input: CreateOrderInput,
): Promise<{ order: OrderDTO; reused: boolean }> {
  const listings = getListingsCollection();
  const orders = getOrdersCollection();

  const listing = await listings.findOne({
    _id: new ObjectId(input.listingId),
    isDeleted: { $ne: true },
  });

  if (!listing) {
    throw createHttpError.notFound("Listing not found");
  }

  if (listing.status === "sold") {
    throw createHttpError.conflict("This listing has already been sold");
  }

  if (listing.status !== "approved" && listing.status !== "active") {
    throw createHttpError.conflict("This listing is not available for purchase");
  }

  if (listing.sellerId === buyer.id) {
    throw createHttpError.forbidden("You cannot purchase your own listing");
  }

  // Reuse existing unpaid pending order for the same buyer + listing
  const existingPending = await orders.findOne({
    buyerId: buyer.id,
    listingId: input.listingId,
    status: "pending",
    paymentStatus: "unpaid",
  });

  if (existingPending) {
    const [enriched] = await enrichOrders([existingPending]);
    return { order: enriched!, reused: true };
  }

  const now = new Date();
  const doc: OrderDocument = {
    buyerId: buyer.id,
    sellerId: listing.sellerId,
    listingId: input.listingId,
    listingTitle: listing.title,
    listingImage: listing.images[0] ?? "",
    listingPrice: listing.price,
    amount: listing.price, // Always sourced from DB, never client
    status: "pending",
    paymentStatus: "unpaid",
    shippingAddress: input.shippingAddress,
    statusHistory: [{ status: "pending", at: now }],
    refundRequested: false,
    createdAt: now,
    updatedAt: now,
  };

  const result = await orders.insertOne(doc);

  await createNotification(listing.sellerId, {
    type: "order_created",
    title: "New Order Received",
    message: `A buyer placed an order for "${listing.title}" (awaiting payment).`,
    link: "/dashboard/seller/sales",
  });

  const [enriched] = await enrichOrders([{ _id: result.insertedId, ...doc }]);
  return { order: enriched!, reused: false };
}

export async function listOrdersByFilter(
  filter: Filter<OrderDocument>,
  query: ListOrdersQuery,
) {
  const orders = getOrdersCollection();
  const merged: Filter<OrderDocument> = { ...filter };

  if (query.status) merged.status = query.status;
  if (query.paymentStatus) merged.paymentStatus = query.paymentStatus;

  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    orders
      .find(merged)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    orders.countDocuments(merged),
  ]);

  const items = await enrichOrders(docs);
  return {
    items,
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getOrderByIdAuthorized(
  user: AuthUser,
  orderId: string,
): Promise<OrderDTO> {
  const orders = getOrdersCollection();
  const doc = await orders.findOne({ _id: new ObjectId(orderId) });

  if (!doc) {
    throw createHttpError.notFound("Order not found");
  }

  const isAllowed =
    user.role === "admin" ||
    doc.buyerId === user.id ||
    doc.sellerId === user.id;

  if (!isAllowed) {
    throw createHttpError.forbidden(
      "You do not have permission to view this order",
    );
  }

  const [enriched] = await enrichOrders([doc]);
  return enriched!;
}

export async function cancelOrderByBuyer(
  buyer: AuthUser,
  orderId: string,
): Promise<OrderDTO> {
  const orders = getOrdersCollection();
  const _id = new ObjectId(orderId);

  const existing = await orders.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Order not found");
  }

  if (existing.buyerId !== buyer.id) {
    throw createHttpError.forbidden("Only the buyer can cancel this order");
  }

  if (existing.status !== "pending" || existing.paymentStatus !== "unpaid") {
    throw createHttpError.conflict(
      "Only pending unpaid orders can be cancelled",
    );
  }

  const now = new Date();
  await orders.updateOne(
    { _id },
    {
      $set: { status: "cancelled", updatedAt: now },
      $push: { statusHistory: { status: "cancelled", at: now } },
    },
  );

  await createNotification(existing.sellerId, {
    type: "order_cancelled",
    title: "Order Cancelled",
    message: `Order for "${existing.listingTitle}" was cancelled by the buyer.`,
    link: "/dashboard/seller/sales",
  });

  const updated = await orders.findOne({ _id });
  const [enriched] = await enrichOrders([updated!]);
  return enriched!;
}

export async function shipOrderBySeller(
  seller: AuthUser,
  orderId: string,
): Promise<OrderDTO> {
  const orders = getOrdersCollection();
  const _id = new ObjectId(orderId);

  const existing = await orders.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Order not found");
  }

  if (existing.sellerId !== seller.id) {
    throw createHttpError.forbidden("Only the order's seller can ship it");
  }

  if (existing.status !== "confirmed") {
    throw createHttpError.conflict("Only confirmed orders can be marked shipped");
  }

  const now = new Date();
  await orders.updateOne(
    { _id },
    {
      $set: { status: "shipped", updatedAt: now },
      $push: { statusHistory: { status: "shipped", at: now } },
    },
  );

  await createNotification(existing.buyerId, {
    type: "order_shipped",
    title: "Order Shipped",
    message: `Your order for "${existing.listingTitle}" has been shipped.`,
    link: `/dashboard/user/orders/${orderId}`,
  });

  const updated = await orders.findOne({ _id });
  const [enriched] = await enrichOrders([updated!]);
  return enriched!;
}

export async function deliverOrderByBuyer(
  buyer: AuthUser,
  orderId: string,
): Promise<OrderDTO> {
  const orders = getOrdersCollection();
  const _id = new ObjectId(orderId);

  const existing = await orders.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Order not found");
  }

  if (existing.buyerId !== buyer.id) {
    throw createHttpError.forbidden(
      "Only the buyer can mark this order as delivered",
    );
  }

  if (existing.status !== "shipped") {
    throw createHttpError.conflict(
      "Only shipped orders can be marked as delivered",
    );
  }

  const now = new Date();
  await orders.updateOne(
    { _id },
    {
      $set: { status: "delivered", updatedAt: now },
      $push: { statusHistory: { status: "delivered", at: now } },
    },
  );

  await createNotification(existing.sellerId, {
    type: "order_delivered",
    title: "Order Delivered",
    message: `The buyer confirmed delivery for "${existing.listingTitle}".`,
    link: "/dashboard/seller/sales",
  });

  const updated = await orders.findOne({ _id });
  const [enriched] = await enrichOrders([updated!]);
  return enriched!;
}

export async function requestRefundByBuyer(
  buyer: AuthUser,
  orderId: string,
  input: RefundRequestInput,
): Promise<OrderDTO> {
  const orders = getOrdersCollection();
  const _id = new ObjectId(orderId);

  const existing = await orders.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Order not found");
  }

  if (existing.buyerId !== buyer.id) {
    throw createHttpError.forbidden(
      "Only the buyer can request a refund for this order",
    );
  }

  if (existing.status !== "confirmed" && existing.status !== "shipped") {
    throw createHttpError.conflict(
      "Refunds can only be requested for confirmed or shipped orders",
    );
  }

  if (existing.refundRequested) {
    throw createHttpError.conflict(
      "A refund has already been requested for this order",
    );
  }

  const now = new Date();
  await orders.updateOne(
    { _id },
    {
      $set: {
        refundRequested: true,
        refundReason: input.reason,
        updatedAt: now,
      },
    },
  );

  await createNotification(existing.sellerId, {
    type: "refund_requested",
    title: "Refund Requested",
    message: `Buyer requested a refund for "${existing.listingTitle}": ${input.reason}`,
    link: "/dashboard/seller/sales",
  });

  const updated = await orders.findOne({ _id });
  const [enriched] = await enrichOrders([updated!]);
  return enriched!;
}
