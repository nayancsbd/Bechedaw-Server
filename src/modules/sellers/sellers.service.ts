import { ObjectId, type Filter, type WithId } from "mongodb";
import { revokeUserSessions } from "../../lib/auth.js";
import {
  getListingsCollection,
  getOrdersCollection,
  getSellerApplicationsCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import {
  COLLECTIONS,
  type SellerApplicationDocument,
  type UserDocument,
} from "../../types/domain.js";
import type { AuthUser } from "../../types/express.js";
import { createNotification } from "../notifications/notifications.service.js";
import type {
  CreateSellerApplicationInput,
  ListAdminSellersQuery,
  ListSellerApplicationsQuery,
  RejectSellerApplicationInput,
  SuspendSellerInput,
} from "./sellers.validation.js";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toApplicationDTO(doc: WithId<SellerApplicationDocument>) {
  return {
    id: doc._id.toHexString(),
    userId: doc.userId,
    businessName: doc.businessName,
    businessDescription: doc.businessDescription,
    nidOrDocument: doc.nidOrDocument,
    status: doc.status,
    ...(doc.reviewedBy ? { reviewedBy: doc.reviewedBy } : {}),
    ...(doc.reviewedAt ? { reviewedAt: doc.reviewedAt } : {}),
    createdAt: doc.createdAt,
  };
}

export async function submitSellerApplication(
  user: AuthUser,
  input: CreateSellerApplicationInput,
) {
  if (user.role === "admin") {
    throw createHttpError.forbidden("Admin accounts cannot apply to become sellers");
  }

  if (user.role === "seller" && user.sellerStatus === "approved") {
    throw createHttpError.conflict("Your seller account is already approved");
  }

  const applications = getSellerApplicationsCollection();
  const existingPending = await applications.findOne({
    userId: user.id,
    status: "pending",
  });

  if (existingPending) {
    throw createHttpError.conflict(
      "You already have a pending seller application",
    );
  }

  const doc: SellerApplicationDocument = {
    userId: user.id,
    businessName: input.businessName,
    businessDescription: input.businessDescription,
    nidOrDocument: input.nidOrDocument,
    status: "pending",
    createdAt: new Date(),
  };

  const result = await applications.insertOne(doc);

  const users = getUsersCollection();
  await users.updateOne(
    { _id: new ObjectId(user.id) },
    {
      $set: {
        role: "seller",
        sellerStatus: "pending",
        businessName: input.businessName,
        businessDescription: input.businessDescription,
        updatedAt: new Date(),
      },
    },
  );

  return {
    id: result.insertedId.toHexString(),
    ...doc,
  };
}

export async function getMyLatestSellerApplication(user: AuthUser) {
  const applications = getSellerApplicationsCollection();
  const latest = await applications.findOne(
    { userId: user.id },
    { sort: { createdAt: -1 } },
  );

  return {
    role: user.role,
    sellerStatus: user.sellerStatus ?? null,
    application: latest ? toApplicationDTO(latest) : null,
  };
}

interface AggregatedSellerRow extends WithId<UserDocument> {
  listingCount: number;
  salesCount: number;
  totalRevenue: number;
}

export async function listSellersAdmin(query: ListAdminSellersQuery) {
  const users = getUsersCollection();
  const match: Filter<UserDocument> = {
    role: "seller",
  };

  if (query.sellerStatus) {
    match.sellerStatus = query.sellerStatus;
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    match.$or = [
      { name: regex },
      { email: regex },
      { businessName: regex },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [rows, total] = await Promise.all([
    users
      .aggregate<AggregatedSellerRow>([
        { $match: match },
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: query.limit },
        {
          $addFields: {
            sellerIdStr: { $toString: "$_id" },
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.LISTINGS,
            let: { sid: "$sellerIdStr" },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ["$sellerId", "$$sid"] },
                  isDeleted: { $ne: true },
                },
              },
              { $count: "count" },
            ],
            as: "listingStats",
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.ORDERS,
            let: { sid: "$sellerIdStr" },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ["$sellerId", "$$sid"] },
                  paymentStatus: "paid",
                },
              },
              {
                $group: {
                  _id: null,
                  count: { $sum: 1 },
                  revenue: { $sum: "$amount" },
                },
              },
            ],
            as: "salesStats",
          },
        },
        {
          $addFields: {
            listingCount: {
              $ifNull: [{ $arrayElemAt: ["$listingStats.count", 0] }, 0],
            },
            salesCount: {
              $ifNull: [{ $arrayElemAt: ["$salesStats.count", 0] }, 0],
            },
            totalRevenue: {
              $ifNull: [{ $arrayElemAt: ["$salesStats.revenue", 0] }, 0],
            },
          },
        },
        {
          $project: {
            sellerIdStr: 0,
            listingStats: 0,
            salesStats: 0,
          },
        },
      ])
      .toArray(),
    users.countDocuments(match),
  ]);

  const items = rows.map((u) => ({
    id: u._id.toHexString(),
    name: u.name,
    email: u.email,
    image: u.profileImage ?? "",
    phone: u.phone ?? "",
    role: u.role,
    sellerStatus: u.sellerStatus ?? null,
    businessName: u.businessName ?? "",
    businessDescription: u.businessDescription ?? "",
    isBanned: Boolean(u.isBanned),
    listingCount: u.listingCount ?? 0,
    salesCount: u.salesCount ?? 0,
    totalRevenue: u.totalRevenue ?? 0,
    createdAt: u.createdAt,
  }));

  return {
    items,
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getSellerDetailAdmin(id: string) {
  const users = getUsersCollection();
  const listings = getListingsCollection();
  const orders = getOrdersCollection();
  const applications = getSellerApplicationsCollection();

  const user = await users.findOne({ _id: new ObjectId(id) });
  if (!user || (user.role !== "seller" && !user.sellerStatus)) {
    throw createHttpError.notFound("Seller not found");
  }

  const [sellerListings, sellerSales, latestApplication] = await Promise.all([
    listings
      .find({ sellerId: id, isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    orders
      .find({ sellerId: id })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    applications.findOne({ userId: id }, { sort: { createdAt: -1 } }),
  ]);

  return {
    seller: {
      id: user._id.toHexString(),
      name: user.name,
      email: user.email,
      image: user.profileImage ?? "",
      phone: user.phone ?? "",
      address: user.address ?? "",
      role: user.role,
      sellerStatus: user.sellerStatus ?? null,
      businessName: user.businessName ?? "",
      businessDescription: user.businessDescription ?? "",
      isBanned: Boolean(user.isBanned),
      createdAt: user.createdAt,
    },
    application: latestApplication ? toApplicationDTO(latestApplication) : null,
    listings: sellerListings.map((l) => ({
      id: l._id.toHexString(),
      title: l.title,
      price: l.price,
      status: l.status,
      isFeatured: Boolean(l.isFeatured),
      views: l.views ?? 0,
      images: l.images,
      createdAt: l.createdAt,
    })),
    sales: sellerSales.map((o) => ({
      id: o._id.toHexString(),
      listingId: o.listingId,
      listingTitle: o.listingTitle,
      buyerId: o.buyerId,
      amount: o.amount,
      status: o.status,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
    })),
  };
}

export async function listSellerApplicationsAdmin(
  query: ListSellerApplicationsQuery,
) {
  const applications = getSellerApplicationsCollection();
  const users = getUsersCollection();

  const filter: Filter<SellerApplicationDocument> = {};
  if (query.status) {
    filter.status = query.status;
  }
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ businessName: regex }, { businessDescription: regex }];
  }

  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    applications
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    applications.countDocuments(filter),
  ]);

  const userIds = Array.from(
    new Set(docs.map((d) => d.userId).filter((id) => ObjectId.isValid(id))),
  );
  const userDocs =
    userIds.length > 0
      ? await users
          .find(
            { _id: { $in: userIds.map((id) => new ObjectId(id)) } },
            {
              projection: {
                _id: 1,
                name: 1,
                email: 1,
                profileImage: 1,
                role: 1,
                sellerStatus: 1,
                isBanned: 1,
              },
            },
          )
          .toArray()
      : [];

  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u]));

  const items = docs.map((doc) => {
    const applicant = userMap.get(doc.userId);
    return {
      ...toApplicationDTO(doc),
      applicant: applicant
        ? {
            id: applicant._id.toHexString(),
            name: applicant.name,
            email: applicant.email,
            image: applicant.profileImage ?? "",
            role: applicant.role,
            sellerStatus: applicant.sellerStatus ?? null,
            isBanned: Boolean(applicant.isBanned),
          }
        : null,
    };
  });

  return {
    items,
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function approveSellerApplicationAdmin(
  adminId: string,
  applicationId: string,
) {
  const applications = getSellerApplicationsCollection();
  const users = getUsersCollection();
  const _id = new ObjectId(applicationId);

  const existing = await applications.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Seller application not found");
  }

  if (existing.status === "approved") {
    throw createHttpError.conflict("Application is already approved");
  }

  const now = new Date();
  await applications.updateOne(
    { _id },
    {
      $set: {
        status: "approved",
        reviewedBy: adminId,
        reviewedAt: now,
      },
    },
  );

  if (ObjectId.isValid(existing.userId)) {
    await users.updateOne(
      { _id: new ObjectId(existing.userId) },
      {
        $set: {
          role: "seller",
          sellerStatus: "approved",
          businessName: existing.businessName,
          businessDescription: existing.businessDescription,
          updatedAt: now,
        },
      },
    );
  }

  await createNotification(existing.userId, {
    type: "seller_approved",
    title: "Seller Application Approved",
    message: `Congratulations! "${existing.businessName}" is now approved. You can start creating listings.`,
    link: "/dashboard/seller",
  });

  return toApplicationDTO({
    ...existing,
    status: "approved",
    reviewedBy: adminId,
    reviewedAt: now,
  });
}

export async function rejectSellerApplicationAdmin(
  adminId: string,
  applicationId: string,
  input: RejectSellerApplicationInput,
) {
  const applications = getSellerApplicationsCollection();
  const users = getUsersCollection();
  const _id = new ObjectId(applicationId);

  const existing = await applications.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Seller application not found");
  }

  if (existing.status === "rejected") {
    throw createHttpError.conflict("Application is already rejected");
  }

  const now = new Date();
  await applications.updateOne(
    { _id },
    {
      $set: {
        status: "rejected",
        reviewedBy: adminId,
        reviewedAt: now,
      },
    },
  );

  // Per S9 spec: role reverts back to "user" on rejection
  if (ObjectId.isValid(existing.userId)) {
    await users.updateOne(
      { _id: new ObjectId(existing.userId) },
      {
        $set: {
          role: "user",
          sellerStatus: "rejected",
          updatedAt: now,
        },
      },
    );
  }

  const reasonSuffix = input.reason ? ` Reason: ${input.reason}` : "";
  await createNotification(existing.userId, {
    type: "seller_rejected",
    title: "Seller Application Rejected",
    message: `Your seller application for "${existing.businessName}" was rejected.${reasonSuffix}`,
    link: "/become-seller",
  });

  return toApplicationDTO({
    ...existing,
    status: "rejected",
    reviewedBy: adminId,
    reviewedAt: now,
  });
}

export async function suspendSellerAdmin(
  sellerId: string,
  input: SuspendSellerInput,
) {
  const users = getUsersCollection();
  const _id = new ObjectId(sellerId);

  const existing = await users.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Seller not found");
  }

  if (existing.role === "admin") {
    throw createHttpError.forbidden("Cannot suspend an admin account");
  }

  const shouldBan = Boolean(input.ban);
  await users.updateOne(
    { _id },
    {
      $set: {
        sellerStatus: "rejected",
        ...(shouldBan ? { isBanned: true } : {}),
        updatedAt: new Date(),
      },
    },
  );

  if (shouldBan) {
    await revokeUserSessions(sellerId);
  }

  const reasonSuffix = input.reason ? ` Reason: ${input.reason}` : "";
  await createNotification(sellerId, {
    type: "seller_suspended",
    title: shouldBan ? "Account Suspended & Banned" : "Seller Account Suspended",
    message: `Your seller privileges have been suspended by an administrator.${reasonSuffix}`,
    link: "/become-seller",
  });

  return {
    id: sellerId,
    role: existing.role,
    sellerStatus: "rejected" as const,
    isBanned: shouldBan ? true : Boolean(existing.isBanned),
  };
}

export async function unsuspendSellerAdmin(sellerId: string) {
  const users = getUsersCollection();
  const _id = new ObjectId(sellerId);

  const existing = await users.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Seller not found");
  }

  if (existing.role === "admin") {
    throw createHttpError.forbidden("Cannot modify an admin account here");
  }

  await users.updateOne(
    { _id },
    {
      $set: {
        role: "seller",
        sellerStatus: "approved",
        isBanned: false,
        updatedAt: new Date(),
      },
    },
  );

  await createNotification(sellerId, {
    type: "seller_unsuspended",
    title: "Seller Account Restored",
    message: "Your seller account has been reinstated. You can manage listings again.",
    link: "/dashboard/seller",
  });

  return {
    id: sellerId,
    role: "seller" as const,
    sellerStatus: "approved" as const,
    isBanned: false,
  };
}
