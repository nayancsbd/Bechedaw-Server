import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  createReview,
  listListingReviewsPublic,
  listMyReviews,
  listSellerReviewsPublic,
  listTestimonials,
} from "./reviews.service.js";
import type {
  CreateReviewInput,
  ListingIdParams,
  ListReviewsQuery,
  SellerIdParams,
  TestimonialsQuery,
} from "./reviews.validation.js";

export const createReviewController = asyncHandler(async (req, res) => {
  const input = req.body as CreateReviewInput;
  const data = await createReview(req.user!.id, input);
  sendSuccess(res, 201, "Review submitted", data);
});

export const listMyReviewsController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListReviewsQuery;
  const data = await listMyReviews(req.user!.id, query);
  sendSuccess(res, 200, "Reviews retrieved", data);
});

export const listSellerReviewsController = asyncHandler(async (req, res) => {
  const { sellerId } = req.params as unknown as SellerIdParams;
  const query = req.query as unknown as ListReviewsQuery;
  const data = await listSellerReviewsPublic(sellerId, query);
  sendSuccess(res, 200, "Seller reviews retrieved", data);
});

export const listListingReviewsController = asyncHandler(async (req, res) => {
  const { listingId } = req.params as unknown as ListingIdParams;
  const query = req.query as unknown as ListReviewsQuery;
  const data = await listListingReviewsPublic(listingId, query);
  sendSuccess(res, 200, "Listing reviews retrieved", data);
});

export const listTestimonialsController = asyncHandler(async (req, res) => {
  const { limit } = req.query as unknown as TestimonialsQuery;
  const data = await listTestimonials(limit);
  sendSuccess(res, 200, "Testimonials retrieved", data);
});
