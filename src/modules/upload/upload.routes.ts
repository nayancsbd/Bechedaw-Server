import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { ApiError } from "../../lib/errors.js";
import { authenticate } from "../../middleware/auth.js";
import { uploadImageController } from "./upload.controller.js";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
} from "./upload.service.js";

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (
      ALLOWED_IMAGE_MIME_TYPES.includes(
        file.mimetype as (typeof ALLOWED_IMAGE_MIME_TYPES)[number],
      )
    ) {
      cb(null, true);
      return;
    }
    cb(new ApiError(400, "Only JPEG, PNG, and WebP images are allowed"));
  },
});

const publicUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many upload requests. Please try again in 15 minutes.",
    });
  },
});

const router = Router();

router.post(
  "/",
  authenticate,
  imageUpload.single("image"),
  uploadImageController,
);

router.post(
  "/public",
  publicUploadLimiter,
  imageUpload.single("image"),
  uploadImageController,
);

export const uploadRouter = router;
