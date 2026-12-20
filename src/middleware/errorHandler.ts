import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { ApiError } from "../lib/errors.js";
import { sendError } from "../lib/response.js";
import { formatZodErrors } from "./validate.js";

interface MongoDuplicateKeyError extends Error {
  code?: number;
  keyValue?: Record<string, unknown>;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ApiError) {
    sendError(res, err.statusCode, err.message, err.errors);
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      sendError(res, 413, "File is too large. Maximum allowed size is 5 MB.");
      return;
    }
    sendError(res, 400, err.message);
    return;
  }

  if (err instanceof ZodError) {
    sendError(res, 422, "Validation failed", formatZodErrors(err));
    return;
  }

  // Malformed JSON request body
  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400 &&
    "body" in err
  ) {
    sendError(res, 400, "Invalid JSON payload");
    return;
  }

  // MongoDB duplicate key error (E11000)
  const mongoErr = err as MongoDuplicateKeyError;
  if (mongoErr && mongoErr.code === 11000) {
    const fields = mongoErr.keyValue ? Object.keys(mongoErr.keyValue).join(", ") : "field";
    sendError(res, 409, `Duplicate value for ${fields}`);
    return;
  }

  // Unexpected error
  const isProd = env.NODE_ENV === "production";
  if (!isProd) {
    console.error("Unhandled error:", err);
  } else {
    console.error("Unhandled error:", err instanceof Error ? err.message : "Unknown error");
  }

  sendError(
    res,
    500,
    isProd ? "Internal server error" : err instanceof Error ? err.message : "Internal server error",
  );
};
