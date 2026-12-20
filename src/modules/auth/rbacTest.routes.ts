import { Router } from "express";
import { sendSuccess } from "../../lib/response.js";
import {
  authenticate,
  authorize,
  requireApprovedSeller,
} from "../../middleware/auth.js";

// TEMPORARY (S3): Remove this file and its mount in src/app.ts after RBAC verification.
const router = Router();

router.get("/admin", authenticate, authorize("admin"), (req, res) => {
  sendSuccess(res, 200, "Admin access granted", req.user);
});

router.get("/user", authenticate, authorize("user"), (req, res) => {
  sendSuccess(res, 200, "User access granted", req.user);
});

router.get("/seller", authenticate, authorize("seller"), (req, res) => {
  sendSuccess(res, 200, "Seller access granted", req.user);
});

router.get(
  "/approved-seller",
  authenticate,
  requireApprovedSeller,
  (req, res) => {
    sendSuccess(res, 200, "Approved seller access granted", req.user);
  },
);

export const rbacTestRouter = router;
