import { ObjectId, type Filter, type WithId } from "mongodb";
import {
  getListingsCollection,
  getOrdersCollection,
  getReviewsCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import type { ReviewDocument } from "../../types/domain.js";
import { getSellerReviewStatsMap } from "../listings/listings.service.js";
import { createNotification } from "../notifications/notifications.service.js";
import type {
  CreateReviewInput,
  ListReviewsQuery,
} from "./reviews.validation.js";

async function enrichPublicReviews(docs: Array<WithId<ReviewDocument>>) {
  if (docs.length === 0) return [];

  const reviewerIds = Array.from(
    new Set(docs.map((d) => d.reviewerId).filter((id) => ObjectId.isValid(id))),
  );
  const listingIds = Array.from(
    new Set(docs.map((d) => d.listingId).filter((id) => ObjectId.isValid(id))),
  );

  const users = getUsersCollection();
  const listings = getListingsCollection();

  const [userDocs, listingDocs] = await Promise.all([
    reviewerIds.length > 0
      ? users
          .find(
            { _id: { $in: reviewerIds.map((id) => new ObjectId(id)) } },
            // Strictly public fields only (never email, phone, or address)
            { projection: { _id: 1, name: 1, profileImage: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    listingIds.length > 0
      ? listings
          .find(
            { _id: { $in: listingIds.map((id) => new ObjectId(id)) } },
            { projection: { _id: 1, title: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u]));
  const listingMap = new Map(listingDocs.map((l) => [l._id.toHexString(), l.title]));

  return docs.map((doc) => {
    const reviewer = userMap.get(doc.reviewerId);
    return {
      id: doc._id.toHexString(),
      rating: doc.rating,
      comment: doc.comment,
      createdAt: doc.createdAt,
      listingTitle: listingMap.get(doc.listingId) ?? "Marketplace Item",
      reviewer: {
        name: reviewer?.name ?? "Verified Buyer",
        image: reviewer?.profileImage ?? "",
      },
    };
  });
}

export async function createReview(
  reviewerId: string,
  input: CreateReviewInput,
) {
  const orders = getOrdersCollection();
  const reviews = getReviewsCollection();

  const order = await orders.findOne({ _id: new ObjectId(input.orderId) });
  if (!order) {
    throw createHttpError.notFound("Order not found");
  }

  if (order.buyerId !== reviewerId) {
    throw createHttpError.forbidden("Only the buyer can review this order");
  }

  if (order.status !== "delivered") {
    throw createHttpError.conflict("You can only review delivered orders");
  }

  const existing = await reviews.findOne({ orderId: input.orderId });
  if (existing) {
    throw createHttpError.conflict("This order has already been reviewed");
  }

  const doc: ReviewDocument = {
    orderId: input.orderId,
    reviewerId,
    sellerId: order.sellerId, // Always sourced from DB order
    listingId: order.listingId, // Always sourced from DB order
    rating: input.rating,
    comment: input.comment,
    createdAt: new Date(),
  };

  let insertedId: ObjectId;
  try {
    const result = await reviews.insertOne(doc);
    insertedId = result.insertedId;
  } catch (err) {
    const mongoErr = err as { code?: number };
    if (mongoErr.code === 11000) {
      throw createHttpError.conflict("This order has already been reviewed");
    }
    throw err;
  }

  await createNotification(order.sellerId, {
    type: "review_received",
    title: "New Review Received",
    message: `A buyer left a ${input.rating}-star review on "${order.listingTitle}".`,
    link: "/dashboard/seller",
  });

  const trustScore = (await getSellerReviewStatsMap([order.sellerId])).get(
    order.sellerId,
  ) ?? { avgRating: input.rating, reviewCount: 1 };

  return {
    id: insertedId.toHexString(),
    ...doc,
    trustScore,
  };
}

export async function listMyReviews(
  reviewerId: string,
  query: ListReviewsQuery,
) {
  const reviews = getReviewsCollection();
  const listings = getListingsCollection();
  const users = getUsersCollection();

  const filter: Filter<ReviewDocument> = { reviewerId };
  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    reviews.countDocuments(filter),
  ]);

  const listingIds = Array.from(
    new Set(docs.map((d) => d.listingId).filter((id) => ObjectId.isValid(id))),
  );
  const sellerIds = Array.from(
    new Set(docs.map((d) => d.sellerId).filter((id) => ObjectId.isValid(id))),
  );

  const [listingDocs, sellerDocs] = await Promise.all([
    listingIds.length > 0
      ? listings
          .find(
            { _id: { $in: listingIds.map((id) => new ObjectId(id)) } },
            { projection: { _id: 1, title: 1, images: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    sellerIds.length > 0
      ? users
          .find(
            { _id: { $in: sellerIds.map((id) => new ObjectId(id)) } },
            { projection: { _id: 1, name: 1, businessName: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
  ]);

  const listingMap = new Map(listingDocs.map((l) => [l._id.toHexString(), l]));
  const sellerMap = new Map(sellerDocs.map((s) => [s._id.toHexString(), s]));

  const items = docs.map((doc) => {
    const listing = listingMap.get(doc.listingId);
    const seller = sellerMap.get(doc.sellerId);
    return {
      id: doc._id.toHexString(),
      orderId: doc.orderId,
      listingId: doc.listingId,
      listingTitle: listing?.title ?? "Marketplace Item",
      listingImage: listing?.images?.[0] ?? "",
      sellerId: doc.sellerId,
      sellerName: seller?.businessName || seller?.name || "Seller",
      rating: doc.rating,
      comment: doc.comment,
      createdAt: doc.createdAt,
    };
  });

  return {
    items,
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function listSellerReviewsPublic(
  sellerId: string,
  query: ListReviewsQuery,
) {
  const reviews = getReviewsCollection();
  const filter: Filter<ReviewDocument> = { sellerId };
  const skip = (query.page - 1) * query.limit;

  const [docs, total, statsMap] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    reviews.countDocuments(filter),
    getSellerReviewStatsMap([sellerId]),
  ]);

  const items = await enrichPublicReviews(docs);
  const trustScore = statsMap.get(sellerId) ?? {
    avgRating: 0,
    reviewCount: 0,
  };

  return {
    items,
    trustScore,
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function listListingReviewsPublic(
  listingId: string,
  query: ListReviewsQuery,
) {
  const reviews = getReviewsCollection();
  const filter: Filter<ReviewDocument> = { listingId };
  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    reviews.countDocuments(filter),
  ]);

  const items = await enrichPublicReviews(docs);
  return {
    items,
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function listTestimonials(limit = 6) {
  const reviews = getReviewsCollection();
  const docs = await reviews
    .find({ rating: { $gte: 4 } })
    .sort({ rating: -1, createdAt: -1 })
    .limit(limit)
    .toArray();

  return enrichPublicReviews(docs);
}
