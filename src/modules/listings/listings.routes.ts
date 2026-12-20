import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import {
  getPublicListingByIdController,
  getRelatedListingsController,
  listDistinctLocationsController,
  listFeaturedListingsController,
  listPublicListingsController,
} from "./listings.controller.js";
import {
  listingIdParamsSchema,
  listPublicListingsQuerySchema,
} from "./listings.validation.js";

const router = Router();

router.get(
  "/",
  validate({ query: listPublicListingsQuerySchema }),
  listPublicListingsController,
);

// Static routes MUST be registered before /:id
router.get("/featured", listFeaturedListingsController);
router.get("/locations", listDistinctLocationsController);

router.get(
  "/:id/related",
  validate({ params: listingIdParamsSchema }),
  getRelatedListingsController,
);

router.get(
  "/:id",
  validate({ params: listingIdParamsSchema }),
  getPublicListingByIdController,
);

export const listingsRouter = router;
