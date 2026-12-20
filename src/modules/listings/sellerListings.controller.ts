import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import type {
  CreateListingInput,
  ListingIdParams,
  ListSellerListingsQuery,
  UpdateListingInput,
} from "./listings.validation.js";
import {
  createSellerListing,
  deleteSellerListing,
  getSellerListingById,
  listSellerListings,
  updateSellerListing,
} from "./sellerListings.service.js";

export const createSellerListingController = asyncHandler(async (req, res) => {
  const input = req.body as CreateListingInput;
  const data = await createSellerListing(req.user!.id, input);
  sendSuccess(res, 201, "Listing submitted for approval", data);
});

export const listSellerListingsController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListSellerListingsQuery;
  const data = await listSellerListings(req.user!.id, query);
  sendSuccess(res, 200, "Seller listings retrieved", data);
});

export const getSellerListingByIdController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as ListingIdParams;
  const data = await getSellerListingById(req.user!.id, id);
  sendSuccess(res, 200, "Seller listing retrieved", data);
});

export const updateSellerListingController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as ListingIdParams;
  const input = req.body as UpdateListingInput;
  const data = await updateSellerListing(req.user!.id, id, input);
  sendSuccess(
    res,
    200,
    data.status === "pending"
      ? "Listing updated and sent for re-approval"
      : "Listing updated",
    data,
  );
});

export const deleteSellerListingController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as ListingIdParams;
  const data = await deleteSellerListing(req.user!.id, id);
  sendSuccess(res, 200, "Listing deleted", data);
});
