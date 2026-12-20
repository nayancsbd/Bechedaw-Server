import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { sendSuccess } from "../../lib/response.js";

export function getHealth(_req: Request, res: Response): void {
  sendSuccess(res, 200, "Bechedaw API is healthy", {
    status: "ok",
    service: "bechedaw-server",
    environment: env.NODE_ENV,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
