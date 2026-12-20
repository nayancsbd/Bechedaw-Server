import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type RequestHandler } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFound.js";
import { healthRouter } from "./modules/health/health.routes.js";

export interface CreateAppOptions {
  authHandler?: RequestHandler;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = express();

  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    }),
  );

  // Better Auth MUST be mounted before express.json() so it can read raw bodies.
  // Express v5 requires the `{*any}` wildcard syntax.
  if (options.authHandler) {
    app.all("/api/auth/{*any}", options.authHandler);
  }

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use(cookieParser());

  app.use("/api/health", healthRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
