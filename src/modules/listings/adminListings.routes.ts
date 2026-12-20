import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  deleteListingAdminController,
  listAdminListingsController,
  toggleListingFeaturedAdminController,
  updateListingStatusAdminController,
} from "./adminListings.controller.js";
import {
  adminUpdateListingStatusSchema,
  listAdminListingsQuerySchema,
  listingIdParamsSchema,
} from "./listings.validation.js";

const router = Router();

router.use(authenticate, authorize("admin"));

router.get(
  "/",
  validate({ query: listAdminListingsQuerySchema }),
  listAdminListingsController,
);

router.patch(
  "/:id/status",
  validate({
    params: listingIdParamsSchema,
    body: adminUpdateListingStatusSchema,
  }),
  updateListingStatusAdminController,
);

router.patch(
  "/:id/feature",
  validate({ params: listingIdParamsSchema }),
  toggleListingFeaturedAdminController,
);

router.delete(
  "/:id",
  validate({ params: listingIdParamsSchema }),
  deleteListingAdminController,
);

export const adminListingsRouter = router;
