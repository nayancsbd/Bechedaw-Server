import { ObjectId, type Filter } from "mongodb";
import {
  getCategoriesCollection,
  getListingsCollection,
  getOrdersCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import type { ListingDocument } from "../../types/domain.js";
import { createNotification } from "../notifications/notifications.service.js";
import { enrichListings, type ListingDTO } from "./listings.service.js";
import type {
  CreateListingInput,
  ListSellerListingsQuery,
  UpdateListingInput,
} from "./listings.validation.js";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function assertActiveCategory(categoryId: string): Promise<void> {
  const categories = getCategoriesCollection();
  const category = await categories.findOne(
    { _id: new ObjectId(categoryId) },
    { projection: { isActive: 1 } },
  );

  if (!category) {
    throw createHttpError.notFound("Selected category does not exist");
  }
  if (!category.isActive) {
    throw createHttpError.badRequest("Selected category is not active");
  }
}

async function hasActiveOrder(listingId: string): Promise<boolean> {
  const orders = getOrdersCollection();
  const active = await orders.findOne(
    {
      listingId,
      status: { $in: ["confirmed", "shipped"] },
    },
    { projection: { _id: 1 } },
  );
  return Boolean(active);
}

export async function createSellerListing(
  sellerId: string,
  input: CreateListingInput,
): Promise<ListingDTO> {
  await assertActiveCategory(input.categoryId);

  const listings = getListingsCollection();
  const now = new Date();

  const doc: ListingDocument = {
    title: input.title,
    description: input.description,
    images: input.images,
    price: input.price,
    categoryId: input.categoryId,
    condition: input.condition,
    location: input.location,
    sellerId,
    status: "pending",
    isFeatured: false,
    views: 0,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  };

  const result = await listings.insertOne(doc);
  const [enriched] = await enrichListings([{ _id: result.insertedId, ...doc }]);
  if (!enriched) {
    throw createHttpError.notFound("Created listing could not be retrieved");
  }
  return enriched;
}

export async function listSellerListings(
  sellerId: string,
  query: ListSellerListingsQuery,
) {
  const listings = getListingsCollection();
  const filter: Filter<ListingDocument> = {
    sellerId,
    isDeleted: { $ne: true },
  };

  if (query.status) {
    filter.status = query.status;
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ title: regex }, { description: regex }];
  }

  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    listings
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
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

export async function getSellerListingById(
  sellerId: string,
  id: string,
): Promise<ListingDTO> {
  const listings = getListingsCollection();
  const doc = await listings.findOne({
    _id: new ObjectId(id),
    isDeleted: { $ne: true },
  });

  if (!doc) {
    throw createHttpError.notFound("Listing not found");
  }

  if (doc.sellerId !== sellerId) {
    throw createHttpError.forbidden(
      "You do not have permission to access this listing",
    );
  }

  const [enriched] = await enrichListings([doc]);
  if (!enriched) {
    throw createHttpError.notFound("Listing not found");
  }
  return enriched;
}

export async function updateSellerListing(
  sellerId: string,
  id: string,
  input: UpdateListingInput,
): Promise<ListingDTO> {
  const listings = getListingsCollection();
  const _id = new ObjectId(id);

  const existing = await listings.findOne({
    _id,
    isDeleted: { $ne: true },
  });

  if (!existing) {
    throw createHttpError.notFound("Listing not found");
  }

  if (existing.sellerId !== sellerId) {
    throw createHttpError.forbidden(
      "You do not have permission to edit this listing",
    );
  }

  if (existing.status === "sold") {
    throw createHttpError.conflict("Sold listings cannot be edited");
  }

  const lockedFieldChanged =
    (input.price !== undefined && input.price !== existing.price) ||
    (input.title !== undefined && input.title !== existing.title) ||
    (input.categoryId !== undefined && input.categoryId !== existing.categoryId);

  if (lockedFieldChanged && (await hasActiveOrder(id))) {
    throw createHttpError.conflict(
      "Cannot change title, price, or category while an order is confirmed or shipped",
    );
  }

  if (
    input.categoryId !== undefined &&
    input.categoryId !== existing.categoryId
  ) {
    await assertActiveCategory(input.categoryId);
  }

  const updates: Partial<ListingDocument> = {
    updatedAt: new Date(),
  };

  if (input.title !== undefined) updates.title = input.title;
  if (input.description !== undefined) updates.description = input.description;
  if (input.images !== undefined) updates.images = input.images;
  if (input.price !== undefined) updates.price = input.price;
  if (input.categoryId !== undefined) updates.categoryId = input.categoryId;
  if (input.condition !== undefined) updates.condition = input.condition;
  if (input.location !== undefined) updates.location = input.location;

  if (existing.status === "approved" || existing.status === "active") {
    updates.status = "pending";
  }

  await listings.updateOne({ _id }, { $set: updates });

  if (input.price !== undefined && input.price < existing.price) {
    const users = getUsersCollection();
    const watchers = await users
      .find(
        {
          wishlist: id,
          isBanned: { $ne: true },
        },
        { projection: { _id: 1 } },
      )
      .toArray();

    const targets = watchers
      .map((u) => u._id.toHexString())
      .filter((uid) => uid !== sellerId);

    if (targets.length > 0) {
      await Promise.allSettled(
        targets.map((uid) =>
          createNotification(uid, {
            type: "price_drop",
            title: "Price Drop on Saved Item!",
            message: `"${updates.title ?? existing.title}" dropped from ৳${existing.price} to ৳${input.price}.`,
            link: `/listings/${id}`,
          }),
        ),
      );
    }
  }

  const updated = await listings.findOne({ _id });
  if (!updated) {
    throw createHttpError.notFound("Listing not found");
  }

  const [enriched] = await enrichListings([updated]);
  if (!enriched) {
    throw createHttpError.notFound("Listing not found");
  }
  return enriched;
}

export async function deleteSellerListing(
  sellerId: string,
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

  if (existing.sellerId !== sellerId) {
    throw createHttpError.forbidden(
      "You do not have permission to delete this listing",
    );
  }

  if (await hasActiveOrder(id)) {
    throw createHttpError.conflict(
      "Cannot delete listing while an order is confirmed or shipped",
    );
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

  return { deletedId: id };
}
