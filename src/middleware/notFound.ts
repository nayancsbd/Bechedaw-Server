import type { Request, Response } from "express";
import { sendError } from "../lib/response.js";

export function notFoundHandler(req: Request, res: Response): void {
  sendError(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
}
