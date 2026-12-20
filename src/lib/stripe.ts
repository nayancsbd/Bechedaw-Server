import Stripe from "stripe";
import { env, requireEnv } from "../config/env.js";
import { createHttpError } from "./errors.js";

let stripeInstance: Stripe | null = null;

export function getStripe(): Stripe {
  if (!stripeInstance) {
    const key = requireEnv("STRIPE_SECRET_KEY");
    stripeInstance = new Stripe(key);
  }
  return stripeInstance;
}

/**
 * Converts a DB order amount (BDT) into Stripe's smallest currency unit
 * using STRIPE_CURRENCY and STRIPE_BDT_PER_USD.
 * Always used for BOTH session creation and finalizePayment verification.
 */
export function calculateStripeAmount(orderAmountBdt: number): {
  currency: string;
  unitAmount: number;
} {
  const currency = env.STRIPE_CURRENCY.toLowerCase();

  if (currency === "usd") {
    const amountUsd = orderAmountBdt / env.STRIPE_BDT_PER_USD;
    const unitAmount = Math.round(amountUsd * 100);
    if (unitAmount < 50) {
      throw createHttpError.badRequest(
        "Order amount is below Stripe's minimum USD charge ($0.50)",
      );
    }
    return { currency, unitAmount };
  }

  // Zero-decimal or standard 2-decimal currencies
  const unitAmount = Math.round(orderAmountBdt * 100);
  if (unitAmount <= 0) {
    throw createHttpError.badRequest("Invalid order amount for checkout");
  }
  return { currency, unitAmount };
}
