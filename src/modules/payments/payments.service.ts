import { ObjectId, type WithId } from "mongodb";
import { nanoid } from "nanoid";
import type Stripe from "stripe";
import { env } from "../../config/env.js";
import {
  getListingsCollection,
  getOrdersCollection,
  getPaymentsCollection,
} from "../../lib/db.js";
import { ApiError, createHttpError } from "../../lib/errors.js";
import { calculateStripeAmount, getStripe } from "../../lib/stripe.js";
import {
  COLLECTIONS,
  type PaymentDocument,
  type PaymentStatus,
} from "../../types/domain.js";
import type { AuthUser } from "../../types/express.js";
import { createNotification } from "../notifications/notifications.service.js";
import type { ListPaymentsQuery } from "./payments.validation.js";

function toPaymentDTO(doc: WithId<PaymentDocument>) {
  return {
    id: doc._id.toHexString(),
    orderId: doc.orderId,
    transactionId: doc.transactionId,
    amount: doc.amount,
    method: doc.method,
    status: doc.status,
    gatewayResponse: doc.gatewayResponse ?? {},
    createdAt: doc.createdAt,
  };
}

function generateTransactionId(): string {
  return `BDW-${nanoid(12).toUpperCase()}`;
}

export async function createCheckoutSession(buyer: AuthUser, orderId: string) {
  const orders = getOrdersCollection();
  const listings = getListingsCollection();
  const payments = getPaymentsCollection();

  const order = await orders.findOne({ _id: new ObjectId(orderId) });
  if (!order) {
    throw createHttpError.notFound("Order not found");
  }

  if (order.buyerId !== buyer.id) {
    throw createHttpError.forbidden("Only the buyer can pay for this order");
  }

  if (order.status !== "pending" || order.paymentStatus !== "unpaid") {
    throw createHttpError.conflict(
      "This order is not eligible for payment (must be pending and unpaid)",
    );
  }

  const listing = await listings.findOne({
    _id: new ObjectId(order.listingId),
    isDeleted: { $ne: true },
  });

  if (!listing || (listing.status !== "approved" && listing.status !== "active")) {
    throw createHttpError.conflict(
      "This listing is no longer available for purchase",
    );
  }

  const stripe = getStripe();

  // Reuse an existing OPEN Stripe Checkout Session for this order if available
  const existingPending = await payments.findOne(
    { orderId, status: "pending" },
    { sort: { createdAt: -1 } },
  );

  const existingSessionId =
    existingPending?.gatewayResponse?.checkoutSessionId;
  if (typeof existingSessionId === "string" && existingSessionId.length > 0) {
    try {
      const existingSession =
        await stripe.checkout.sessions.retrieve(existingSessionId);
      if (existingSession.status === "open" && existingSession.url) {
        return {
          url: existingSession.url,
          sessionId: existingSession.id,
          transactionId: existingPending!.transactionId,
          reused: true,
        };
      }
      if (existingSession.status === "expired") {
        await payments.updateOne(
          { _id: existingPending!._id, status: "pending" },
          {
            $set: {
              status: "failed",
              "gatewayResponse.failureReason": "Checkout session expired",
            },
          },
        );
      }
    } catch {
      // Session unavailable upstream; fall through and create a fresh session
    }
  }

  // Strictly calculate from DB order.amount (never trust client input)
  const { currency, unitAmount } = calculateStripeAmount(order.amount);
  const transactionId = generateTransactionId();

  const paymentDoc: PaymentDocument = {
    orderId,
    transactionId,
    amount: order.amount,
    method: "stripe",
    status: "pending",
    gatewayResponse: {
      currency,
      unitAmount,
    },
    createdAt: new Date(),
  };

  const inserted = await payments.insertOne(paymentDoc);
  const paymentId = inserted.insertedId.toHexString();

  const productImages =
    order.listingImage &&
    (order.listingImage.startsWith("https://") ||
      order.listingImage.startsWith("http://"))
      ? [order.listingImage]
      : [];

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: orderId,
      customer_email: buyer.email,
      metadata: {
        orderId,
        paymentId,
        transactionId,
        buyerId: buyer.id,
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency,
            unit_amount: unitAmount,
            product_data: {
              name: order.listingTitle,
              ...(productImages.length > 0 ? { images: productImages } : {}),
            },
          },
        },
      ],
      success_url: `${env.CLIENT_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.CLIENT_URL}/checkout/cancel?order=${orderId}`,
    });
  } catch (err) {
    await payments.updateOne(
      { _id: inserted.insertedId },
      {
        $set: {
          status: "failed",
          "gatewayResponse.failureReason":
            err instanceof Error ? err.message : "Stripe session creation failed",
        },
      },
    );
    throw new ApiError(502, "Failed to create Stripe checkout session");
  }

  await payments.updateOne(
    { _id: inserted.insertedId },
    {
      $set: {
        "gatewayResponse.checkoutSessionId": session.id,
        "gatewayResponse.checkoutUrl": session.url,
      },
    },
  );

  if (!session.url) {
    throw new ApiError(502, "Stripe did not return a checkout URL");
  }

  return {
    url: session.url,
    sessionId: session.id,
    transactionId,
    reused: false,
  };
}

/**
 * Idempotent payment finalizer shared by BOTH the Stripe webhook and
 * GET /api/payments/verify?session_id=.
 */
export async function finalizePayment(sessionOrId: string | Stripe.Checkout.Session) {
  const stripe = getStripe();
  const session =
    typeof sessionOrId === "string"
      ? await stripe.checkout.sessions.retrieve(sessionOrId)
      : await stripe.checkout.sessions.retrieve(sessionOrId.id);

  const orderId = session.metadata?.orderId;
  const paymentId = session.metadata?.paymentId;

  if (!orderId || !paymentId || !ObjectId.isValid(orderId) || !ObjectId.isValid(paymentId)) {
    throw createHttpError.badRequest(
      "Stripe session is missing required order/payment metadata",
    );
  }

  const orders = getOrdersCollection();
  const payments = getPaymentsCollection();
  const listings = getListingsCollection();

  const order = await orders.findOne({ _id: new ObjectId(orderId) });
  if (!order) {
    throw createHttpError.notFound("Order not found");
  }

  const payment = await payments.findOne({ _id: new ObjectId(paymentId) });
  if (!payment) {
    throw createHttpError.notFound("Payment record not found");
  }

  // Already finalized (idempotent fast path)
  if (payment.status === "paid" && order.paymentStatus === "paid") {
    return {
      status: "paid" as const,
      alreadyProcessed: true,
      orderId,
      payment: toPaymentDTO(payment),
    };
  }

  if (payment.status === "refunded") {
    return {
      status: "refunded" as const,
      alreadyProcessed: true,
      orderId,
      payment: toPaymentDTO(payment),
    };
  }

  // Confirm paid status directly from Stripe
  if (session.payment_status !== "paid") {
    return {
      status: "pending" as const,
      alreadyProcessed: false,
      orderId,
      payment: toPaymentDTO(payment),
    };
  }

  // Confirm currency and amount match DB order.amount (prefer amount recorded on session creation)
  const expectedCurrency =
    typeof payment.gatewayResponse?.currency === "string"
      ? payment.gatewayResponse.currency.toLowerCase()
      : calculateStripeAmount(order.amount).currency;
  const expectedUnitAmount =
    typeof payment.gatewayResponse?.unitAmount === "number"
      ? payment.gatewayResponse.unitAmount
      : calculateStripeAmount(order.amount).unitAmount;

  if (
    session.currency?.toLowerCase() !== expectedCurrency ||
    session.amount_total !== expectedUnitAmount
  ) {
    await payments.updateOne(
      { _id: payment._id, status: "pending" },
      {
        $set: {
          status: "failed",
          "gatewayResponse.failureReason": "Amount or currency mismatch",
          "gatewayResponse.receivedCurrency": session.currency,
          "gatewayResponse.receivedAmountTotal": session.amount_total,
        },
      },
    );
    throw createHttpError.conflict("Payment amount verification failed");
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? null;

  const now = new Date();

  // Atomically claim the listing as SOLD (only if still approved/active & not deleted)
  const soldListing = await listings.findOneAndUpdate(
    {
      _id: new ObjectId(order.listingId),
      status: { $in: ["approved", "active"] },
      isDeleted: { $ne: true },
    },
    {
      $set: {
        status: "sold",
        isFeatured: false,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  // Race condition: listing was already sold to another buyer -> refund via Stripe!
  if (!soldListing) {
    let refundStatus: PaymentStatus = "failed";
    let refundId: string | null = null;
    let refundError: string | null = null;

    if (paymentIntentId) {
      try {
        const refund = await stripe.refunds.create({
          payment_intent: paymentIntentId,
          reason: "duplicate",
        });
        refundId = refund.id;
        refundStatus = "refunded";
      } catch (err) {
        refundError =
          err instanceof Error ? err.message : "Automatic Stripe refund failed";
      }
    }

    await payments.updateOne(
      { _id: payment._id },
      {
        $set: {
          status: refundStatus,
          "gatewayResponse.checkoutSessionId": session.id,
          "gatewayResponse.paymentIntentId": paymentIntentId,
          "gatewayResponse.refundId": refundId,
          "gatewayResponse.refundReason": "listing_already_sold",
          ...(refundError ? { "gatewayResponse.refundError": refundError } : {}),
        },
      },
    );

    await orders.updateOne(
      { _id: order._id },
      {
        $set: {
          status: "refunded",
          paymentStatus: refundStatus === "refunded" ? "refunded" : "failed",
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: "refunded",
            at: now,
            note: "Listing was already sold; payment refunded automatically",
          },
        },
      },
    );

    await createNotification(order.buyerId, {
      type: "payment_refunded",
      title: "Payment Refunded",
      message: `Sorry, "${order.listingTitle}" was already sold. Your payment has been ${
        refundStatus === "refunded" ? "refunded" : "flagged for manual refund"
      }.`,
      link: `/dashboard/user/orders/${orderId}`,
    });

    const updatedPayment = await payments.findOne({ _id: payment._id });
    return {
      status: refundStatus,
      alreadyProcessed: false,
      reason: "listing_already_sold",
      orderId,
      payment: toPaymentDTO(updatedPayment!),
    };
  }

  // Mark payment as paid (guarded by unique partial index payments_one_paid_per_order)
  try {
    await payments.updateOne(
      { _id: payment._id },
      {
        $set: {
          status: "paid",
          "gatewayResponse.checkoutSessionId": session.id,
          "gatewayResponse.paymentIntentId": paymentIntentId,
          "gatewayResponse.paymentStatus": session.payment_status,
          "gatewayResponse.amountTotal": session.amount_total,
          "gatewayResponse.paidAt": now.toISOString(),
        },
      },
    );
  } catch (err) {
    const mongoErr = err as { code?: number };
    if (mongoErr.code === 11000) {
      // Another concurrent call already recorded the paid payment for this order
      const existingPaid = await payments.findOne({ orderId, status: "paid" });
      if (existingPaid) {
        return {
          status: "paid" as const,
          alreadyProcessed: true,
          orderId,
          payment: toPaymentDTO(existingPaid),
        };
      }
    }
    throw err;
  }

  await orders.updateOne(
    { _id: order._id },
    {
      $set: {
        status: "confirmed",
        paymentStatus: "paid",
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: "confirmed",
          at: now,
        },
      },
    },
  );

  await Promise.all([
    createNotification(order.buyerId, {
      type: "payment_success",
      title: "Payment Successful",
      message: `Your payment for "${order.listingTitle}" (${payment.transactionId}) is confirmed.`,
      link: `/dashboard/user/orders/${orderId}`,
    }),
    createNotification(order.sellerId, {
      type: "order_confirmed",
      title: "New Paid Order",
      message: `"${order.listingTitle}" has been paid for and is ready to ship.`,
      link: "/dashboard/seller/sales",
    }),
  ]);

  const updatedPayment = await payments.findOne({ _id: payment._id });
  return {
    status: "paid" as const,
    alreadyProcessed: false,
    orderId,
    payment: toPaymentDTO(updatedPayment!),
  };
}

export async function markPaymentFailed(
  session: Stripe.Checkout.Session,
  reason: string,
) {
  const payments = getPaymentsCollection();
  const orders = getOrdersCollection();

  const paymentId = session.metadata?.paymentId;
  const filter =
    paymentId && ObjectId.isValid(paymentId)
      ? { _id: new ObjectId(paymentId), status: "pending" as const }
      : {
          "gatewayResponse.checkoutSessionId": session.id,
          status: "pending" as const,
        };

  const updated = await payments.findOneAndUpdate(
    filter,
    {
      $set: {
        status: "failed",
        "gatewayResponse.failureReason": reason,
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) return null;

  if (ObjectId.isValid(updated.orderId)) {
    await orders.updateOne(
      {
        _id: new ObjectId(updated.orderId),
        status: "pending",
        paymentStatus: "unpaid",
      },
      {
        $set: {
          paymentStatus: "failed",
          updatedAt: new Date(),
        },
      },
    );
  }

  return toPaymentDTO(updated);
}

export async function verifyPaymentForBuyer(buyer: AuthUser, sessionId: string) {
  const stripe = getStripe();
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    throw createHttpError.notFound("Checkout session not found");
  }

  const orderId = session.metadata?.orderId;
  if (!orderId || !ObjectId.isValid(orderId)) {
    throw createHttpError.badRequest("Invalid checkout session metadata");
  }

  const orders = getOrdersCollection();
  const order = await orders.findOne(
    { _id: new ObjectId(orderId) },
    { projection: { buyerId: 1 } },
  );

  if (!order) {
    throw createHttpError.notFound("Order not found");
  }

  if (order.buyerId !== buyer.id) {
    throw createHttpError.forbidden(
      "You do not have permission to verify this payment",
    );
  }

  return finalizePayment(session);
}

interface AggregatedPaymentRow extends WithId<PaymentDocument> {
  order?: {
    buyerId: string;
    sellerId: string;
    listingId: string;
    listingTitle: string;
    listingImage: string;
    status: string;
    paymentStatus: string;
  };
}

async function listPaymentsForParty(
  partyField: "buyerId" | "sellerId",
  userId: string,
  query: ListPaymentsQuery,
) {
  const payments = getPaymentsCollection();
  const matchPayment: Record<string, unknown> = {};
  if (query.status) {
    matchPayment.status = query.status;
  }

  const skip = (query.page - 1) * query.limit;

  const basePipeline = [
    ...(Object.keys(matchPayment).length > 0 ? [{ $match: matchPayment }] : []),
    {
      $addFields: {
        orderObjectId: {
          $convert: { input: "$orderId", to: "objectId", onError: null, onNull: null },
        },
      },
    },
    {
      $lookup: {
        from: COLLECTIONS.ORDERS,
        localField: "orderObjectId",
        foreignField: "_id",
        as: "orderDoc",
      },
    },
    { $unwind: "$orderDoc" },
    { $match: { [`orderDoc.${partyField}`]: userId } },
  ];

  const [rows, countRows] = await Promise.all([
    payments
      .aggregate<AggregatedPaymentRow>([
        ...basePipeline,
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: query.limit },
        {
          $project: {
            orderId: 1,
            transactionId: 1,
            amount: 1,
            method: 1,
            status: 1,
            createdAt: 1,
            order: {
              buyerId: "$orderDoc.buyerId",
              sellerId: "$orderDoc.sellerId",
              listingId: "$orderDoc.listingId",
              listingTitle: "$orderDoc.listingTitle",
              listingImage: "$orderDoc.listingImage",
              status: "$orderDoc.status",
              paymentStatus: "$orderDoc.paymentStatus",
            },
          },
        },
      ])
      .toArray(),
    payments
      .aggregate<{ total: number }>([...basePipeline, { $count: "total" }])
      .toArray(),
  ]);

  const total = countRows[0]?.total ?? 0;

  return {
    items: rows.map((r) => ({
      id: r._id.toHexString(),
      orderId: r.orderId,
      transactionId: r.transactionId,
      amount: r.amount,
      method: r.method,
      status: r.status,
      createdAt: r.createdAt,
      order: r.order ?? null,
    })),
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function listMyPayments(buyerId: string, query: ListPaymentsQuery) {
  return listPaymentsForParty("buyerId", buyerId, query);
}

export async function listSellerPayments(
  sellerId: string,
  query: ListPaymentsQuery,
) {
  return listPaymentsForParty("sellerId", sellerId, query);
}
