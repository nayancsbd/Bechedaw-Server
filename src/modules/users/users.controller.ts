import { ZodError } from "zod";
import { asyncHandler } from "../../lib/asyncHandler.js";
import { createHttpError } from "../../lib/errors.js";
import { sendSuccess } from "../../lib/response.js";
import { formatZodErrors } from "../../middleware/validate.js";
import {
  addToWishlist,
  banUserAdmin,
  getMyProfile,
  getUserDetailAdmin,
  getWishlist,
  listUsersAdmin,
  promoteUserToSellerAdmin,
  removeFromWishlist,
  unbanUserAdmin,
  updateMyProfile,
} from "./users.service.js";
import {
  updateProfileSchema,
  type ListAdminUsersQuery,
  type UserIdParams,
  type WishlistListingParams,
} from "./users.validation.js";

export const getMyProfileController = asyncHandler(async (req, res) => {
  const data = await getMyProfile(req.user!.id);
  sendSuccess(res, 200, "Profile retrieved", data);
});

export const updateMyProfileController = asyncHandler(async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    // S10 explicitly requires 400 for strict profile validation errors
    const err: ZodError = parsed.error;
    throw createHttpError.badRequest(
      "Invalid or restricted profile fields",
      formatZodErrors(err),
    );
  }

  const data = await updateMyProfile(req.user!, parsed.data);
  sendSuccess(res, 200, "Profile updated", data);
});

export const getWishlistController = asyncHandler(async (req, res) => {
  const data = await getWishlist(req.user!.id);
  sendSuccess(res, 200, "Wishlist retrieved", data);
});

export const addToWishlistController = asyncHandler(async (req, res) => {
  const { listingId } = req.params as unknown as WishlistListingParams;
  const data = await addToWishlist(req.user!.id, listingId);
  sendSuccess(res, 200, "Added to wishlist", data);
});

export const removeFromWishlistController = asyncHandler(async (req, res) => {
  const { listingId } = req.params as unknown as WishlistListingParams;
  const data = await removeFromWishlist(req.user!.id, listingId);
  sendSuccess(res, 200, "Removed from wishlist", data);
});

export const listUsersAdminController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListAdminUsersQuery;
  const data = await listUsersAdmin(query);
  sendSuccess(res, 200, "Users retrieved", data);
});

export const getUserDetailAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as UserIdParams;
  const data = await getUserDetailAdmin(id);
  sendSuccess(res, 200, "User details retrieved", data);
});

export const banUserAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as UserIdParams;
  const data = await banUserAdmin(req.user!.id, id);
  sendSuccess(res, 200, "User banned", data);
});

export const unbanUserAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as UserIdParams;
  const data = await unbanUserAdmin(id);
  sendSuccess(res, 200, "User unbanned", data);
});

export const promoteUserToSellerAdminController = asyncHandler(
  async (req, res) => {
    const { id } = req.params as unknown as UserIdParams;
    const data = await promoteUserToSellerAdmin(req.user!.id, id);
    sendSuccess(res, 200, "User promoted to approved seller", data);
  },
);
