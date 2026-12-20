import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { optionalAuthenticate } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { aiChatController } from "./ai.controller.js";
import { aiChatSchema } from "./ai.validation.js";

const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many messages sent. Please wait a minute and try again.",
    });
  },
});

const router = Router();

router.post(
  "/chat",
  aiRateLimiter,
  optionalAuthenticate,
  validate({ body: aiChatSchema }),
  aiChatController,
);

export const aiRouter = router;
