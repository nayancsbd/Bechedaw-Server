import { Router } from "express";
import { sendSuccess } from "../../lib/response.js";
import { authenticate } from "../../middleware/auth.js";

const router = Router();

router.get("/", authenticate, (req, res) => {
  sendSuccess(res, 200, "Authenticated user retrieved", req.user);
});

export const meRouter = router;
