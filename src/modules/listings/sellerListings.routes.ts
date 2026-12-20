import { Router } from "express";
import { authenticate, requireApprovedSeller } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  createListingSchema,
  listingIdParamsSchema,
  listSellerListingsQuerySchema,
  updateListingSchema,
} from "./listings.validation.js";
import {
  createSellerListingController,
  deleteSellerListingController,
  getSellerListingByIdController,
  listSellerListingsController,
  updateSellerListingController,
} from "./sellerListings.controller.js";

const router = Router();

router.use(authenticate, requireApprovedSeller);

router.post(
  "/",
  validate({ body: createListingSchema }),
  createSellerListingController,
);

router.get(
  "/",
  validate({ query: listSellerListingsQuerySchema }),
  listSellerListingsController,
);

router.get(
  "/:id",
  validate({ params: listingIdParamsSchema }),
  getSellerListingByIdController,
);

router.put(
  "/:id",
  validate({ params: listingIdParamsSchema, body: updateListingSchema }),
  updateSellerListingController,
);

router.delete(
  "/:id",
  validate({ params: listingIdParamsSchema }),
  deleteSellerListingController,
);

export const sellerListingsRouter = router;
