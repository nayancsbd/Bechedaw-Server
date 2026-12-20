import { ObjectId, type Filter, type WithId } from "mongodb";
import { revokeUserSessions } from "../../lib/auth.js";
import {
  getListingsCollection,
  getOrdersCollection,
  getSellerApplicationsCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import type { UserDocument } from "../../types/domain.js";
import type { AuthUser } from "../../types/express.js";
import { enrichListings, PUBLIC_LISTING_FILTER } from "../listings/listings.service.js";
import { createNotification } from "../notifications/notifications.service.js";
import type {
  ListAdminUsersQuery,
  UpdateProfileInput,
} from "./users.validation.js";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toSafeUserDTO(doc: WithId<UserDocument>) {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    email: doc.email,
    profileImage: doc.profileImage ?? "",
    phone: doc.phone ?? "",
    address: doc.address ?? "",
    role: doc.role,
    sellerStatus: doc.sellerStatus ?? null,
    businessName: doc.businessName ?? "",
    businessDescription: doc.businessDescription ?? "",
    isBanned: Boolean(doc.isBanned),
    wishlist: Array.isArray(doc.wishlist) ? doc.wishlist : [],
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function getMyProfile(userId: string) {
  const users = getUsersCollection();
  const doc = await users.findOne({ _id: new ObjectId(userId) });
  if (!doc) {
    throw createHttpError.notFound("User not found");
  }
  return toSafeUserDTO(doc);
}

export async function updateMyProfile(
  authUser: AuthUser,
  input: UpdateProfileInput,
) {
  const wantsBusinessEdit =
    input.businessName !== undefined || input.businessDescription !== undefined;

  if (wantsBusinessEdit && authUser.role !== "seller") {
    throw createHttpError.forbidden(
      "Only seller accounts can update business details",
    );
  }

  const users = getUsersCollection();
  const _id = new ObjectId(authUser.id);

  const updates: Partial<UserDocument> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) updates.name = input.name;
  if (input.profileImage !== undefined) updates.profileImage = input.profileImage;
  if (input.phone !== undefined) updates.phone = input.phone;
  if (input.address !== undefined) updates.address = input.address;
  if (input.businessName !== undefined) updates.businessName = input.businessName;
  if (input.businessDescription !== undefined) {
    updates.businessDescription = input.businessDescription;
  }

  const updated = await users.findOneAndUpdate(
    { _id },
    { $set: updates },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw createHttpError.notFound("User not found");
  }

  return toSafeUserDTO(updated);
}

export async function getWishlist(userId: string) {
  const users = getUsersCollection();
  const listings = getListingsCollection();

  const user = await users.findOne(
    { _id: new ObjectId(userId) },
    { projection: { wishlist: 1 } },
  );
  if (!user) {
    throw createHttpError.notFound("User not found");
  }

  const ids = Array.isArray(user.wishlist)
    ? user.wishlist.filter((id) => ObjectId.isValid(id))
    : [];

  if (ids.length === 0) {
    return [];
  }

  const docs = await listings
    .find({
      _id: { $in: ids.map((id) => new ObjectId(id)) },
      ...PUBLIC_LISTING_FILTER,
    })
    .sort({ createdAt: -1 })
    .toArray();

  return enrichListings(docs);
}

export async function addToWishlist(userId: string, listingId: string) {
  const listings = getListingsCollection();
  const users = getUsersCollection();

  const listing = await listings.findOne(
    { _id: new ObjectId(listingId), isDeleted: { $ne: true } },
    { projection: { _id: 1 } },
  );
  if (!listing) {
    throw createHttpError.notFound("Listing not found");
  }

  const updated = await users.findOneAndUpdate(
    { _id: new ObjectId(userId) },
    {
      $addToSet: { wishlist: listingId },
      $set: { updatedAt: new Date() },
    },
    { returnDocument: "after", projection: { wishlist: 1 } },
  );

  if (!updated) {
    throw createHttpError.notFound("User not found");
  }

  return {
    listingId,
    wishlist: updated.wishlist ?? [],
  };
}

export async function removeFromWishlist(userId: string, listingId: string) {
  const listings = getListingsCollection();
  const users = getUsersCollection();

  const listing = await listings.findOne(
    { _id: new ObjectId(listingId) },
    { projection: { _id: 1 } },
  );
  if (!listing) {
    throw createHttpError.notFound("Listing not found");
  }

  const updated = await users.findOneAndUpdate(
    { _id: new ObjectId(userId) },
    {
      $pull: { wishlist: listingId },
      $set: { updatedAt: new Date() },
    },
    { returnDocument: "after", projection: { wishlist: 1 } },
  );

  if (!updated) {
    throw createHttpError.notFound("User not found");
  }

  return {
    listingId,
    wishlist: updated.wishlist ?? [],
  };
}

export async function listUsersAdmin(query: ListAdminUsersQuery) {
  const users = getUsersCollection();
  const filter: Filter<UserDocument> = {};

  if (query.role) {
    filter.role = query.role;
  }

  if (query.isBanned !== undefined) {
    filter.isBanned = query.isBanned;
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    users
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    users.countDocuments(filter),
  ]);

  return {
    items: docs.map(toSafeUserDTO),
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getUserDetailAdmin(userId: string) {
  const users = getUsersCollection();
  const orders = getOrdersCollection();

  const user = await users.findOne({ _id: new ObjectId(userId) });
  if (!user) {
    throw createHttpError.notFound("User not found");
  }

  const userOrders = await orders
    .find({
      $or: [{ buyerId: userId }, { sellerId: userId }],
    })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  return {
    user: toSafeUserDTO(user),
    orders: userOrders.map((o) => ({
      id: o._id.toHexString(),
      listingId: o.listingId,
      listingTitle: o.listingTitle,
      buyerId: o.buyerId,
      sellerId: o.sellerId,
      amount: o.amount,
      status: o.status,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
    })),
  };
}

export async function banUserAdmin(adminId: string, targetUserId: string) {
  if (adminId === targetUserId) {
    throw createHttpError.forbidden("You cannot ban your own account");
  }

  const users = getUsersCollection();
  const _id = new ObjectId(targetUserId);

  const existing = await users.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("User not found");
  }

  if (existing.role === "admin") {
    throw createHttpError.forbidden("Cannot ban an administrator account");
  }

  await users.updateOne(
    { _id },
    {
      $set: {
        isBanned: true,
        updatedAt: new Date(),
      },
    },
  );

  const sessionsRevoked = await revokeUserSessions(targetUserId);

  return {
    id: targetUserId,
    isBanned: true,
    sessionsRevoked,
  };
}

export async function unbanUserAdmin(targetUserId: string) {
  const users = getUsersCollection();
  const _id = new ObjectId(targetUserId);

  const existing = await users.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("User not found");
  }

  await users.updateOne(
    { _id },
    {
      $set: {
        isBanned: false,
        updatedAt: new Date(),
      },
    },
  );

  return {
    id: targetUserId,
    isBanned: false,
  };
}

export async function promoteUserToSellerAdmin(
  adminId: string,
  targetUserId: string,
) {
  const users = getUsersCollection();
  const applications = getSellerApplicationsCollection();
  const _id = new ObjectId(targetUserId);

  const existing = await users.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("User not found");
  }

  if (existing.role === "admin") {
    throw createHttpError.forbidden(
      "Cannot change role of an administrator account",
    );
  }

  if (existing.role === "seller" && existing.sellerStatus === "approved") {
    throw createHttpError.conflict("User is already an approved seller");
  }

  const now = new Date();
  const businessName = existing.businessName?.trim() || `${existing.name}'s Store`;
  const businessDescription =
    existing.businessDescription?.trim() ||
    "Promoted to approved seller by administrator.";

  await users.updateOne(
    { _id },
    {
      $set: {
        role: "seller",
        sellerStatus: "approved",
        businessName,
        businessDescription,
        updatedAt: now,
      },
    },
  );

  await applications.insertOne({
    userId: targetUserId,
    businessName,
    businessDescription,
    nidOrDocument: "",
    status: "approved",
    reviewedBy: adminId,
    reviewedAt: now,
    createdAt: now,
  });

  await createNotification(targetUserId, {
    type: "seller_approved",
    title: "Promoted to Approved Seller",
    message:
      "An administrator has promoted your account to an approved seller. You can now create listings.",
    link: "/dashboard/seller",
  });

  const updated = await users.findOne({ _id });
  if (!updated) {
    throw createHttpError.notFound("User not found");
  }
  return toSafeUserDTO(updated);
}
