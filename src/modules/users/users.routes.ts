import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  addToWishlistController,
  banUserAdminController,
  getMyProfileController,
  getUserDetailAdminController,
  getWishlistController,
  listUsersAdminController,
  promoteUserToSellerAdminController,
  removeFromWishlistController,
  unbanUserAdminController,
  updateMyProfileController,
} from "./users.controller.js";
import {
  listAdminUsersQuerySchema,
  userIdParamsSchema,
  wishlistListingParamsSchema,
} from "./users.validation.js";

// Profile routes: mounted at /api/profile
const profileRouter = Router();
profileRouter.use(authenticate);
profileRouter.get("/", getMyProfileController);
profileRouter.patch("/", updateMyProfileController);

// Wishlist routes: mounted at /api/wishlist
const wishlistRouter = Router();
wishlistRouter.use(authenticate);
wishlistRouter.get("/", getWishlistController);
wishlistRouter.post(
  "/:listingId",
  validate({ params: wishlistListingParamsSchema }),
  addToWishlistController,
);
wishlistRouter.delete(
  "/:listingId",
  validate({ params: wishlistListingParamsSchema }),
  removeFromWishlistController,
);

// Admin user management routes: mounted at /api/admin/users
const adminUsersRouter = Router();
adminUsersRouter.use(authenticate, authorize("admin"));

adminUsersRouter.get(
  "/",
  validate({ query: listAdminUsersQuerySchema }),
  listUsersAdminController,
);
adminUsersRouter.get(
  "/:id",
  validate({ params: userIdParamsSchema }),
  getUserDetailAdminController,
);
adminUsersRouter.patch(
  "/:id/ban",
  validate({ params: userIdParamsSchema }),
  banUserAdminController,
);
adminUsersRouter.patch(
  "/:id/unban",
  validate({ params: userIdParamsSchema }),
  unbanUserAdminController,
);
adminUsersRouter.patch(
  "/:id/promote-seller",
  validate({ params: userIdParamsSchema }),
  promoteUserToSellerAdminController,
);

export const profileRouterExport = profileRouter;
export const wishlistRouterExport = wishlistRouter;
export const adminUsersRouterExport = adminUsersRouter;
