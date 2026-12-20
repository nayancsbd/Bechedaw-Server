import type { Request, Response } from "express";
import type Stripe from "stripe";
import { requireEnv } from "../../config/env.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import { getStripe } from "../../lib/stripe.js";
import {
  createCheckoutSession,
  finalizePayment,
  listMyPayments,
  listSellerPayments,
  markPaymentFailed,
  verifyPaymentForBuyer,
} from "./payments.service.js";
import type {
  CreateCheckoutInput,
  ListPaymentsQuery,
  VerifyPaymentQuery,
} from "./payments.validation.js";

export const createCheckoutController = asyncHandler(async (req, res) => {
  const { orderId } = req.body as CreateCheckoutInput;
  const data = await createCheckoutSession(req.user!, orderId);
  sendSuccess(
    res,
    200,
    data.reused ? "Reusing open checkout session" : "Checkout session created",
    data,
  );
});

export const verifyPaymentController = asyncHandler(async (req, res) => {
  const { session_id } = req.query as unknown as VerifyPaymentQuery;
  const data = await verifyPaymentForBuyer(req.user!, session_id);
  sendSuccess(res, 200, "Payment verification completed", data);
});

export const listMyPaymentsController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListPaymentsQuery;
  const data = await listMyPayments(req.user!.id, query);
  sendSuccess(res, 200, "Payments retrieved", data);
});

export const listSellerPaymentsController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListPaymentsQuery;
  const data = await listSellerPayments(req.user!.id, query);
  sendSuccess(res, 200, "Seller payments retrieved", data);
});

export async function stripeWebhookController(
  req: Request,
  res: Response,
): Promise<void> {
  const sig = req.headers["stripe-signature"];
  if (!sig || typeof sig !== "string") {
    res.status(400).json({
      success: false,
      message: "Missing stripe-signature header",
    });
    return;
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripe();
    const webhookSecret = requireEnv("STRIPE_WEBHOOK_SECRET");
    event = stripe.webhooks.constructEvent(req.body as Buffer, sig, webhookSecret);
  } catch (err) {
    res.status(400).json({
      success: false,
      message:
        err instanceof Error
          ? `Webhook signature verification failed: ${err.message}`
          : "Webhook signature verification failed",
    });
    return;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        await finalizePayment(session);
        break;
      }
      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        await markPaymentFailed(session, "Checkout session expired");
        break;
      }
      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        await markPaymentFailed(session, "Async payment failed");
        break;
      }
      default:
        break;
    }

    res.status(200).json({ received: true });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to process webhook event";
    console.error("[stripe-webhook] error:", msg);
    const status = err instanceof Error && "statusCode" in err
      ? (err as { statusCode?: number }).statusCode ?? 500
      : 500;
    if (status >= 400 && status < 500) {
      res.status(200).json({ received: true, note: msg });
      return;
    }
    res.status(500).json({ received: false, message: msg });
  }
}
