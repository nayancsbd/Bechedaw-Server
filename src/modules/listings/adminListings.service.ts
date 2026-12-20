import { ObjectId, type Filter, type Sort, type WithId } from "mongodb";
import {
  getCategoriesCollection,
  getListingsCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import type { ListingDocument } from "../../types/domain.js";
import { createNotification } from "../notifications/notifications.service.js";
import {
  getSellerReviewStatsMap,
  type ListingDTO,
} from "./listings.service.js";
import type {
  AdminListingSortOption,
  AdminUpdateListingStatusInput,
  ListAdminListingsQuery,
} from "./listings.validation.js";

export interface AdminSellerInfo {
  id: string;
  name: string;
  email: string;
  businessName: string;
  image: string;
  avgRating: number;
  reviewCount: number;
}

export interface AdminListingDTO extends Omit<ListingDTO, "seller"> {
  seller: AdminSellerInfo;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function resolveAdminSort(sort: AdminListingSortOption): Sort {
  switch (sort) {
    case "oldest":
      return { createdAt: 1 };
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

async function enrichAdminListings(
  docs: Array<WithId<ListingDocument>>,
): Promise<AdminListingDTO[]> {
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
            {
              projection: {
                _id: 1,
                name: 1,
                email: 1,
                businessName: 1,
                profileImage: 1,
              },
            },
          )
          .toArray()
      : Promise.resolve([]),
    getSellerReviewStatsMap(sellerIds),
  ]);

  const categoryMap = new Map<string, string>();
  for (const c of categoryDocs) {
    categoryMap.set(c._id.toHexString(), c.name);
  }

  const sellerMap = new Map<string, AdminSellerInfo>();
  for (const u of userDocs) {
    const id = u._id.toHexString();
    const rating = reviewStats.get(id) ?? { avgRating: 0, reviewCount: 0 };
    sellerMap.set(id, {
      id,
      name: u.name,
      email: u.email,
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
    const seller: AdminSellerInfo = sellerMap.get(doc.sellerId) ?? {
      id: doc.sellerId,
      name: "Unknown Seller",
      email: "",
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

export async function listAdminListings(query: ListAdminListingsQuery) {
  const listings = getListingsCollection();
  const filter: Filter<ListingDocument> = {
    isDeleted: { $ne: true },
  };

  if (query.status) {
    filter.status = query.status;
  }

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
        return { items: [], total: 0, page: query.page, pages: 1 };
      }
      filter.categoryId = matched._id.toHexString();
    }
  }

  if (query.seller) {
    if (ObjectId.isValid(query.seller)) {
      filter.sellerId = query.seller;
    } else {
      const users = getUsersCollection();
      const regex = new RegExp(escapeRegex(query.seller), "i");
      const matchedUsers = await users
        .find(
          {
            $or: [
              { name: regex },
              { email: regex },
              { businessName: regex },
            ],
          },
          { projection: { _id: 1 } },
        )
        .toArray();
      if (matchedUsers.length === 0) {
        return { items: [], total: 0, page: query.page, pages: 1 };
      }
      filter.sellerId = {
        $in: matchedUsers.map((u) => u._id.toHexString()),
      };
    }
  }

  const sort = resolveAdminSort(query.sort);
  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    listings.find(filter).sort(sort).skip(skip).limit(query.limit).toArray(),
    listings.countDocuments(filter),
  ]);

  const items = await enrichAdminListings(docs);
  const pages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items,
    total,
    page: query.page,
    pages,
  };
}

export async function updateListingStatusAdmin(
  id: string,
  input: AdminUpdateListingStatusInput,
): Promise<AdminListingDTO> {
  const listings = getListingsCollection();
  const _id = new ObjectId(id);

  const existing = await listings.findOne({
    _id,
    isDeleted: { $ne: true },
  });

  if (!existing) {
    throw createHttpError.notFound("Listing not found");
  }

  if (existing.status === "sold") {
    throw createHttpError.conflict(
      "Cannot change moderation status of a sold listing",
    );
  }

  const updates: Partial<ListingDocument> = {
    status: input.status,
    updatedAt: new Date(),
  };

  // Only approved listings may stay featured
  if (input.status !== "approved") {
    updates.isFeatured = false;
  }

  await listings.updateOne({ _id }, { $set: updates });

  if (input.status === "approved") {
    await createNotification(existing.sellerId, {
      type: "listing_approved",
      title: "Listing Approved",
      message: `Your listing "${existing.title}" is now live on Bechedaw.com.`,
      link: "/dashboard/seller/listings",
    });
  } else if (input.status === "rejected") {
    const reasonSuffix = input.reason ? ` Reason: ${input.reason}` : "";
    await createNotification(existing.sellerId, {
      type: "listing_rejected",
      title: "Listing Rejected",
      message: `Your listing "${existing.title}" was rejected by moderation.${reasonSuffix}`,
      link: "/dashboard/seller/listings",
    });
  }

  const updated = await listings.findOne({ _id });
  if (!updated) {
    throw createHttpError.notFound("Listing not found");
  }
  const [enriched] = await enrichAdminListings([updated]);
  if (!enriched) {
    throw createHttpError.notFound("Listing not found");
  }
  return enriched;
}

export async function toggleListingFeaturedAdmin(
  id: string,
): Promise<AdminListingDTO> {
  const listings = getListingsCollection();
  const _id = new ObjectId(id);

  const existing = await listings.findOne({
    _id,
    isDeleted: { $ne: true },
  });

  if (!existing) {
    throw createHttpError.notFound("Listing not found");
  }

  const nextFeatured = !existing.isFeatured;
  if (
    nextFeatured &&
    existing.status !== "approved" &&
    existing.status !== "active"
  ) {
    throw createHttpError.conflict("Only approved listings can be featured");
  }

  await listings.updateOne(
    { _id },
    {
      $set: {
        isFeatured: nextFeatured,
        updatedAt: new Date(),
      },
    },
  );

  const updated = await listings.findOne({ _id });
  if (!updated) {
    throw createHttpError.notFound("Listing not found");
  }
  const [enriched] = await enrichAdminListings([updated]);
  if (!enriched) {
    throw createHttpError.notFound("Listing not found");
  }
  return enriched;
}

export async function deleteListingAdmin(
  id: string,
): Promise<{ deletedId: string }> {
  const listings = getListingsCollection();
  const _id = new ObjectId(id);

  const existing = await listings.findOne({
    _id,
    isDeleted: { $ne: true },
  });

  if (!existing) {
    throw createHttpError.notFound("Listing not found");
  }

  await listings.updateOne(
    { _id },
    {
      $set: {
        isDeleted: true,
        isFeatured: false,
        updatedAt: new Date(),
      },
    },
  );

  await createNotification(existing.sellerId, {
    type: "listing_removed",
    title: "Listing Removed",
    message: `Your listing "${existing.title}" was removed by an administrator.`,
    link: "/dashboard/seller/listings",
  });

  return { deletedId: id };
}
