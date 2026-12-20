import { Router } from "express";
import { authenticate } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  createReviewController,
  listListingReviewsController,
  listMyReviewsController,
  listSellerReviewsController,
  listTestimonialsController,
} from "./reviews.controller.js";
import {
  createReviewSchema,
  listingIdParamsSchema,
  listReviewsQuerySchema,
  sellerIdParamsSchema,
  testimonialsQuerySchema,
} from "./reviews.validation.js";

const router = Router();

router.post(
  "/",
  authenticate,
  validate({ body: createReviewSchema }),
  createReviewController,
);

router.get(
  "/my",
  authenticate,
  validate({ query: listReviewsQuerySchema }),
  listMyReviewsController,
);

router.get(
  "/testimonials",
  validate({ query: testimonialsQuerySchema }),
  listTestimonialsController,
);

router.get(
  "/seller/:sellerId",
  validate({ params: sellerIdParamsSchema, query: listReviewsQuerySchema }),
  listSellerReviewsController,
);

router.get(
  "/listing/:listingId",
  validate({ params: listingIdParamsSchema, query: listReviewsQuerySchema }),
  listListingReviewsController,
);

export const reviewsRouter = router;
