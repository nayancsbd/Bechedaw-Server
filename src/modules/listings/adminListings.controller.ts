import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  deleteListingAdmin,
  listAdminListings,
  toggleListingFeaturedAdmin,
  updateListingStatusAdmin,
} from "./adminListings.service.js";
import type {
  AdminUpdateListingStatusInput,
  ListAdminListingsQuery,
  ListingIdParams,
} from "./listings.validation.js";

export const listAdminListingsController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListAdminListingsQuery;
  const data = await listAdminListings(query);
  sendSuccess(res, 200, "Admin listings retrieved", data);
});

export const updateListingStatusAdminController = asyncHandler(
  async (req, res) => {
    const { id } = req.params as unknown as ListingIdParams;
    const input = req.body as AdminUpdateListingStatusInput;
    const data = await updateListingStatusAdmin(id, input);
    sendSuccess(res, 200, `Listing status updated to ${data.status}`, data);
  },
);

export const toggleListingFeaturedAdminController = asyncHandler(
  async (req, res) => {
    const { id } = req.params as unknown as ListingIdParams;
    const data = await toggleListingFeaturedAdmin(id);
    sendSuccess(
      res,
      200,
      data.isFeatured ? "Listing marked as featured" : "Listing unfeatured",
      data,
    );
  },
);

export const deleteListingAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as ListingIdParams;
  const data = await deleteListingAdmin(id);
  sendSuccess(res, 200, "Listing removed", data);
});
