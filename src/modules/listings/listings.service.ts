import { ObjectId, type Filter, type Sort, type WithId } from "mongodb";
import {
  getCategoriesCollection,
  getListingsCollection,
  getReviewsCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import type {
  ListingCondition,
  ListingDocument,
  ListingStatus,
} from "../../types/domain.js";
import type {
  ListingSortOption,
  ListPublicListingsQuery,
} from "./listings.validation.js";

export interface PublicSellerSummary {
  id: string;
  name: string;
  businessName: string;
  image: string;
  avgRating: number;
  reviewCount: number;
}

export interface ListingDTO {
  id: string;
  title: string;
  description: string;
  images: string[];
  price: number;
  categoryId: string;
  categoryName: string;
  condition: ListingCondition;
  location: string;
  sellerId: string;
  seller: PublicSellerSummary;
  status: ListingStatus;
  isFeatured: boolean;
  views: number;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const PUBLIC_LISTING_FILTER: Filter<ListingDocument> = {
  status: { $in: ["approved", "active"] },
  isDeleted: { $ne: true },
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function resolveSort(sort: ListingSortOption): Sort {
  switch (sort) {
    case "price_asc":
      return { price: 1, createdAt: -1 };
    case "price_desc":
      return { price: -1, createdAt: -1 };
    case "popular":
      return { views: -1, createdAt: -1 };
    case "newest":
    default:
      return { createdAt: -1 };
  }
}

interface ReviewStatRow {
  _id: string;
  avgRating: number;
  reviewCount: number;
}

export async function getSellerReviewStatsMap(
  sellerIds: string[],
): Promise<Map<string, { avgRating: number; reviewCount: number }>> {
  const statsMap = new Map<string, { avgRating: number; reviewCount: number }>();
  if (sellerIds.length === 0) return statsMap;

  const reviews = getReviewsCollection();
  const rows = await reviews
    .aggregate<ReviewStatRow>([
      { $match: { sellerId: { $in: sellerIds } } },
      {
        $group: {
          _id: "$sellerId",
          avgRating: { $avg: "$rating" },
          reviewCount: { $sum: 1 },
        },
      },
    ])
    .toArray();

  for (const row of rows) {
    statsMap.set(row._id, {
      avgRating: Math.round((row.avgRating ?? 0) * 10) / 10,
      reviewCount: row.reviewCount ?? 0,
    });
  }

  return statsMap;
}

export async function enrichListings(
  docs: Array<WithId<ListingDocument>>,
): Promise<ListingDTO[]> {
  if (docs.length === 0) return [];

  const categoryIds = Array.from(
    new Set(docs.map((d) => d.categoryId).filter((id) => ObjectId.isValid(id))),
  );
  const sellerIds = Array.from(new Set(docs.map((d) => d.sellerId)));
  const sellerObjectIds = sellerIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const categories = getCategoriesCollection();
  const users = getUsersCollection();

  const [categoryDocs, userDocs, reviewStats] = await Promise.all([
    categoryIds.length > 0
      ? categories
          .find(
            { _id: { $in: categoryIds.map((id) => new ObjectId(id)) } },
            { projection: { _id: 1, name: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    sellerObjectIds.length > 0
      ? users
          .find(
            { _id: { $in: sellerObjectIds } },
            // Never expose email, phone, or address in public seller summaries
            { projection: { _id: 1, name: 1, businessName: 1, profileImage: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    getSellerReviewStatsMap(sellerIds),
  ]);

  const categoryMap = new Map<string, string>();
  for (const c of categoryDocs) {
    categoryMap.set(c._id.toHexString(), c.name);
  }

  const sellerMap = new Map<string, PublicSellerSummary>();
  for (const u of userDocs) {
    const id = u._id.toHexString();
    const rating = reviewStats.get(id) ?? { avgRating: 0, reviewCount: 0 };
    sellerMap.set(id, {
      id,
      name: u.name,
      businessName: u.businessName ?? "",
      image: u.profileImage ?? "",
      avgRating: rating.avgRating,
      reviewCount: rating.reviewCount,
    });
  }

  return docs.map((doc) => {
    const rating = reviewStats.get(doc.sellerId) ?? {
      avgRating: 0,
      reviewCount: 0,
    };
    const seller: PublicSellerSummary = sellerMap.get(doc.sellerId) ?? {
      id: doc.sellerId,
      name: "Bechedaw Seller",
      businessName: "",
      image: "",
      avgRating: rating.avgRating,
      reviewCount: rating.reviewCount,
    };

    return {
      id: doc._id.toHexString(),
      title: doc.title,
      description: doc.description,
      images: doc.images,
      price: doc.price,
      categoryId: doc.categoryId,
      categoryName: categoryMap.get(doc.categoryId) ?? "Uncategorized",
      condition: doc.condition,
      location: doc.location,
      sellerId: doc.sellerId,
      seller,
      status: doc.status,
      isFeatured: Boolean(doc.isFeatured),
      views: doc.views ?? 0,
      isDeleted: Boolean(doc.isDeleted),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  });
}

export async function listPublicListings(query: ListPublicListingsQuery) {
  const listings = getListingsCollection();
  const filter: Filter<ListingDocument> = { ...PUBLIC_LISTING_FILTER };

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ title: regex }, { description: regex }];
  }

  if (query.category) {
    if (ObjectId.isValid(query.category)) {
      filter.categoryId = query.category;
    } else {
      const categories = getCategoriesCollection();
      const matched = await categories.findOne(
        {
          name: { $regex: `^${escapeRegex(query.category)}$`, $options: "i" },
        },
        { projection: { _id: 1 } },
      );
      if (!matched) {
        return {
          items: [],
          total: 0,
          page: query.page,
          pages: 1,
        };
      }
      filter.categoryId = matched._id.toHexString();
    }
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const priceFilter: Record<string, number> = {};
    if (query.minPrice !== undefined) priceFilter.$gte = query.minPrice;
    if (query.maxPrice !== undefined) priceFilter.$lte = query.maxPrice;
    filter.price = priceFilter;
  }

  if (query.condition && query.condition.length > 0) {
    filter.condition = { $in: query.condition as ListingCondition[] };
  }

  if (query.location) {
    filter.location = new RegExp(escapeRegex(query.location), "i");
  }

  const sort = resolveSort(query.sort);
  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    listings.find(filter).sort(sort).skip(skip).limit(query.limit).toArray(),
    listings.countDocuments(filter),
  ]);

  const items = await enrichListings(docs);
  const pages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items,
    total,
    page: query.page,
    pages,
  };
}

export async function listFeaturedListings(limit = 8): Promise<ListingDTO[]> {
  const listings = getListingsCollection();
  const docs = await listings
    .find({
      ...PUBLIC_LISTING_FILTER,
      isFeatured: true,
    })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();

  return enrichListings(docs);
}

export async function listDistinctLocations(): Promise<string[]> {
  const listings = getListingsCollection();
  const raw = await listings.distinct("location", PUBLIC_LISTING_FILTER);
  return raw
    .filter((loc): loc is string => typeof loc === "string" && loc.trim().length > 0)
    .map((loc) => loc.trim())
    .sort((a, b) => a.localeCompare(b));
}

export async function getPublicListingById(id: string): Promise<ListingDTO> {
  const listings = getListingsCollection();
  const _id = new ObjectId(id);

  const updated = await listings.findOneAndUpdate(
    {
      _id,
      ...PUBLIC_LISTING_FILTER,
    },
    { $inc: { views: 1 } },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw createHttpError.notFound("Listing not found");
  }

  const [enriched] = await enrichListings([updated]);
  if (!enriched) {
    throw createHttpError.notFound("Listing not found");
  }
  return enriched;
}

export async function getRelatedListings(
  id: string,
  limit = 4,
): Promise<ListingDTO[]> {
  const listings = getListingsCollection();
  const _id = new ObjectId(id);

  const current = await listings.findOne(
    { _id, ...PUBLIC_LISTING_FILTER },
    { projection: { categoryId: 1 } },
  );

  if (!current) {
    throw createHttpError.notFound("Listing not found");
  }

  const docs = await listings
    .find({
      ...PUBLIC_LISTING_FILTER,
      categoryId: current.categoryId,
      _id: { $ne: _id },
    })
    .sort({ isFeatured: -1, views: -1, createdAt: -1 })
    .limit(limit)
    .toArray();

  return enrichListings(docs);
}
