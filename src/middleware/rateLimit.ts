import type { NextFunction, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const authWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many authentication attempts. Please try again later.",
    });
  },
});

export function authMutationRateLimit(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.method !== "POST" || req.path.endsWith("/sign-out")) {
    next();
    return;
  }
  authWriteLimiter(req, res, next);
}

const apiWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many write requests. Please slow down and try again shortly.",
    });
  },
});

export function writeApiRateLimit(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (
    !WRITE_METHODS.has(req.method) ||
    req.path.startsWith("/api/payments/webhook") ||
    req.path.startsWith("/api/auth") ||
    req.path.startsWith("/api/ai/chat") ||
    req.path.startsWith("/api/upload/public")
  ) {
    next();
    return;
  }
  apiWriteLimiter(req, res, next);
}
