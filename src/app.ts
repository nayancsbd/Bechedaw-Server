import { toNodeHandler } from "better-auth/node";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, {
  type Express,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { initAuth } from "./lib/auth.js";
import { connectDB, ensureIndexes } from "./lib/db.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFound.js";
import {
  authMutationRateLimit,
  writeApiRateLimit,
} from "./middleware/rateLimit.js";
import {
  adminOrdersRouter,
  adminReviewsRouter,
  adminTransactionsRouter,
} from "./modules/admin/admin.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import {
  adminAnalyticsRouter,
  sellerAnalyticsRouter,
  userAnalyticsRouter,
} from "./modules/analytics/analytics.routes.js";
import { rbacTestRouter } from "./modules/auth/rbacTest.routes.js";
import {
  adminCategoriesRouter,
  categoriesRouter,
} from "./modules/categories/categories.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { adminListingsRouter } from "./modules/listings/adminListings.routes.js";
import { listingsRouter } from "./modules/listings/listings.routes.js";
import { sellerListingsRouter } from "./modules/listings/sellerListings.routes.js";
import { meRouter } from "./modules/me/me.routes.js";
import { notificationsRouter } from "./modules/notifications/notifications.routes.js";
import { ordersRouter, sellerOrdersRouter } from "./modules/orders/orders.routes.js";
import { stripeWebhookController } from "./modules/payments/payments.controller.js";
import {
  paymentsRouter,
  sellerPaymentsRouter,
} from "./modules/payments/payments.routes.js";
import { reviewsRouter } from "./modules/reviews/reviews.routes.js";
import {
  adminSellerApplicationsRouter,
  adminSellersRouterExport,
  sellerApplicationsRouter,
} from "./modules/sellers/sellers.routes.js";
import { uploadRouter } from "./modules/upload/upload.routes.js";
import {
  adminUsersRouterExport,
  profileRouterExport,
  wishlistRouterExport,
} from "./modules/users/users.routes.js";

export interface CreateAppOptions {
  authHandler?: RequestHandler;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = express();

  app.set("trust proxy", 1);

  const createHelmet = (
    typeof helmet === "function"
      ? helmet
      : (helmet as unknown as { default: () => RequestHandler }).default
  ) as unknown as () => RequestHandler;
  app.use(createHelmet());
  if (env.NODE_ENV !== "test") {
    app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
  }
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    }),
  );

  if (options.authHandler) {
    app.all("/api/auth/{*any}", authMutationRateLimit, options.authHandler);
  }

  app.post(
    "/api/payments/webhook",
    express.raw({ type: "application/json", limit: "1mb" }),
    stripeWebhookController,
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use(cookieParser());
  app.use(writeApiRateLimit);

  app.get("/", (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Bechedaw API is running",
      data: { health: "/api/health" },
    });
  });

  app.use("/api/health", healthRouter);
  app.use("/api/me", meRouter);
  app.use("/api/upload", uploadRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/categories", categoriesRouter);
  app.use("/api/admin/categories", adminCategoriesRouter);
  app.use("/api/listings", listingsRouter);
  app.use("/api/admin/listings", adminListingsRouter);
  app.use("/api/seller/listings", sellerListingsRouter);
  app.use("/api/seller-applications", sellerApplicationsRouter);
  app.use("/api/admin/sellers", adminSellersRouterExport);
  app.use("/api/admin/seller-applications", adminSellerApplicationsRouter);
  app.use("/api/profile", profileRouterExport);
  app.use("/api/wishlist", wishlistRouterExport);
  app.use("/api/admin/users", adminUsersRouterExport);
  app.use("/api/orders", ordersRouter);
  app.use("/api/seller/orders", sellerOrdersRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/seller/payments", sellerPaymentsRouter);
  app.use("/api/reviews", reviewsRouter);
  app.use("/api/admin/orders", adminOrdersRouter);
  app.use("/api/admin/transactions", adminTransactionsRouter);
  app.use("/api/admin/reviews", adminReviewsRouter);
  app.use("/api/user/analytics", userAnalyticsRouter);
  app.use("/api/seller/analytics", sellerAnalyticsRouter);
  app.use("/api/admin/analytics", adminAnalyticsRouter);
  app.use("/api/ai", aiRouter);
  if (env.NODE_ENV !== "production") {
    app.use("/api/test-rbac", rbacTestRouter);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const globalForApp = globalThis as typeof globalThis & {
  __bechedawAppPromise?: Promise<Express>;
};

async function getInitializedApp(): Promise<Express> {
  if (!globalForApp.__bechedawAppPromise) {
    globalForApp.__bechedawAppPromise = (async () => {
      const { db, client } = await connectDB();
      await ensureIndexes(db);
      const auth = initAuth(db, client);
      return createApp({
        authHandler: toNodeHandler(auth),
      });
    })().catch((err) => {
      globalForApp.__bechedawAppPromise = undefined;
      throw err;
    });
  }
  return globalForApp.__bechedawAppPromise;
}

export default async function handler(
  req: Request,
  res: Response,
): Promise<void> {
  const app = await getInitializedApp();
  app(req, res);
}
