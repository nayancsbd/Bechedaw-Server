import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  getPublicListingById,
  getRelatedListings,
  listDistinctLocations,
  listFeaturedListings,
  listPublicListings,
} from "./listings.service.js";
import type {
  ListingIdParams,
  ListPublicListingsQuery,
} from "./listings.validation.js";

export const listPublicListingsController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListPublicListingsQuery;
  const data = await listPublicListings(query);
  sendSuccess(res, 200, "Listings retrieved", data);
});

export const listFeaturedListingsController = asyncHandler(async (_req, res) => {
  const data = await listFeaturedListings(8);
  sendSuccess(res, 200, "Featured listings retrieved", data);
});

export const listDistinctLocationsController = asyncHandler(
  async (_req, res) => {
    const data = await listDistinctLocations();
    sendSuccess(res, 200, "Locations retrieved", data);
  },
);

export const getPublicListingByIdController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as ListingIdParams;
  const data = await getPublicListingById(id);
  sendSuccess(res, 200, "Listing retrieved", data);
});

export const getRelatedListingsController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as ListingIdParams;
  const data = await getRelatedListings(id, 4);
  sendSuccess(res, 200, "Related listings retrieved", data);
});
