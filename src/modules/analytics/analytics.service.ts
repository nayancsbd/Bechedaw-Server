import { ObjectId } from "mongodb";
import {
  getListingsCollection,
  getOrdersCollection,
  getReviewsCollection,
  getSellerApplicationsCollection,
  getUsersCollection,
} from "../../lib/db.js";
import { COLLECTIONS } from "../../types/domain.js";

interface MonthlyRow {
  _id: string;
  value: number;
}

interface StatusCountRow {
  _id: string | null;
  count: number;
}

interface CountRow {
  count: number;
}

interface SumRow {
  total: number;
}

export interface MonthlyPoint {
  month: string;
  value: number;
}

const REVENUE_MATCH = {
  paymentStatus: "paid" as const,
  status: { $nin: ["refunded", "cancelled"] as const },
};

function getLast12Months(): { months: string[]; startDate: Date } {
  const now = new Date();
  const months: string[] = [];
  const startDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1),
  );

  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    months.push(`${yyyy}-${mm}`);
  }

  return { months, startDate };
}

function fillMonthlySeries(months: string[], rows: MonthlyRow[]): MonthlyPoint[] {
  const map = new Map(rows.map((r) => [r._id, r.value]));
  return months.map((month) => ({
    month,
    value: map.get(month) ?? 0,
  }));
}

function normalizeListingStatusCounts(rows: StatusCountRow[]) {
  const counts = new Map(rows.map((r) => [r._id ?? "unknown", r.count]));
  const active = (counts.get("approved") ?? 0) + (counts.get("active") ?? 0);
  const pending = counts.get("pending") ?? 0;
  const sold = counts.get("sold") ?? 0;
  const rejected = counts.get("rejected") ?? 0;
  return {
    active,
    pending,
    sold,
    rejected,
    total: active + pending + sold + rejected,
  };
}

export async function getUserAnalytics(userId: string) {
  const orders = getOrdersCollection();
  const users = getUsersCollection();
  const reviews = getReviewsCollection();

  const [orderFacets, userFacet, reviewFacets] = await Promise.all([
    orders
      .aggregate<{
        totalOrders: CountRow[];
        totalSpent: SumRow[];
        recentOrders: Array<{
          _id: ObjectId;
          listingId: string;
          listingTitle: string;
          listingImage: string;
          amount: number;
          status: string;
          paymentStatus: string;
          createdAt: Date;
        }>;
      }>([
        { $match: { buyerId: userId } },
        {
          $facet: {
            totalOrders: [{ $count: "count" }],
            totalSpent: [
              { $match: REVENUE_MATCH },
              { $group: { _id: null, total: { $sum: "$amount" } } },
            ],
            recentOrders: [
              { $sort: { createdAt: -1 } },
              { $limit: 5 },
              {
                $project: {
                  listingId: 1,
                  listingTitle: 1,
                  listingImage: 1,
                  amount: 1,
                  status: 1,
                  paymentStatus: 1,
                  createdAt: 1,
                },
              },
            ],
          },
        },
      ])
      .toArray(),
    users
      .aggregate<{ wishlistCount: number }>([
        { $match: { _id: new ObjectId(userId) } },
        {
          $project: {
            _id: 0,
            wishlistCount: { $size: { $ifNull: ["$wishlist", []] } },
          },
        },
      ])
      .toArray(),
    reviews
      .aggregate<{
        recentReviews: Array<{
          _id: ObjectId;
          orderId: string;
          listingId: string;
          listingTitle: string;
          rating: number;
          comment: string;
          createdAt: Date;
        }>;
      }>([
        { $match: { reviewerId: userId } },
        {
          $facet: {
            recentReviews: [
              { $sort: { createdAt: -1 } },
              { $limit: 5 },
              {
                $addFields: {
                  listingObjId: {
                    $convert: {
                      input: "$listingId",
                      to: "objectId",
                      onError: null,
                      onNull: null,
                    },
                  },
                },
              },
              {
                $lookup: {
                  from: COLLECTIONS.LISTINGS,
                  localField: "listingObjId",
                  foreignField: "_id",
                  as: "listingDoc",
                },
              },
              {
                $project: {
                  orderId: 1,
                  listingId: 1,
                  rating: 1,
                  comment: 1,
                  createdAt: 1,
                  listingTitle: {
                    $ifNull: [
                      { $arrayElemAt: ["$listingDoc.title", 0] },
                      "Marketplace Item",
                    ],
                  },
                },
              },
            ],
          },
        },
      ])
      .toArray(),
  ]);

  const orderData = orderFacets[0];
  const reviewData = reviewFacets[0];

  return {
    totalOrders: orderData?.totalOrders[0]?.count ?? 0,
    totalSpent: orderData?.totalSpent[0]?.total ?? 0,
    wishlistCount: userFacet[0]?.wishlistCount ?? 0,
    recentOrders: (orderData?.recentOrders ?? []).map((o) => ({
      id: o._id.toHexString(),
      listingId: o.listingId,
      listingTitle: o.listingTitle,
      listingImage: o.listingImage,
      amount: o.amount,
      status: o.status,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
    })),
    recentReviews: (reviewData?.recentReviews ?? []).map((r) => ({
      id: r._id.toHexString(),
      orderId: r.orderId,
      listingId: r.listingId,
      listingTitle: r.listingTitle,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt,
    })),
  };
}

export async function getSellerAnalytics(sellerId: string) {
  const listings = getListingsCollection();
  const orders = getOrdersCollection();
  const { months, startDate } = getLast12Months();

  const [listingFacets, orderFacets] = await Promise.all([
    listings
      .aggregate<{ byStatus: StatusCountRow[] }>([
        { $match: { sellerId, isDeleted: { $ne: true } } },
        {
          $facet: {
            byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          },
        },
      ])
      .toArray(),
    orders
      .aggregate<{
        totalOrders: CountRow[];
        totalRevenue: SumRow[];
        pendingShipments: CountRow[];
        recentOrders: Array<{
          _id: ObjectId;
          listingId: string;
          listingTitle: string;
          listingImage: string;
          amount: number;
          status: string;
          paymentStatus: string;
          createdAt: Date;
        }>;
        monthlyOrders: MonthlyRow[];
        monthlyRevenue: MonthlyRow[];
      }>([
        { $match: { sellerId } },
        {
          $facet: {
            totalOrders: [{ $count: "count" }],
            totalRevenue: [
              { $match: REVENUE_MATCH },
              { $group: { _id: null, total: { $sum: "$amount" } } },
            ],
            pendingShipments: [
              { $match: { status: "confirmed", paymentStatus: "paid" } },
              { $count: "count" },
            ],
            recentOrders: [
              { $sort: { createdAt: -1 } },
              { $limit: 5 },
              {
                $project: {
                  listingId: 1,
                  listingTitle: 1,
                  listingImage: 1,
                  amount: 1,
                  status: 1,
                  paymentStatus: 1,
                  createdAt: 1,
                },
              },
            ],
            monthlyOrders: [
              { $match: { createdAt: { $gte: startDate } } },
              {
                $group: {
                  _id: {
                    $dateToString: { format: "%Y-%m", date: "$createdAt" },
                  },
                  value: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
            monthlyRevenue: [
              {
                $match: {
                  ...REVENUE_MATCH,
                  createdAt: { $gte: startDate },
                },
              },
              {
                $group: {
                  _id: {
                    $dateToString: { format: "%Y-%m", date: "$createdAt" },
                  },
                  value: { $sum: "$amount" },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ])
      .toArray(),
  ]);

  const orderData = orderFacets[0];
  const listingsByStatus = normalizeListingStatusCounts(
    listingFacets[0]?.byStatus ?? [],
  );

  return {
    listingsByStatus,
    totalOrders: orderData?.totalOrders[0]?.count ?? 0,
    totalRevenue: orderData?.totalRevenue[0]?.total ?? 0,
    pendingShipments: orderData?.pendingShipments[0]?.count ?? 0,
    recentOrders: (orderData?.recentOrders ?? []).map((o) => ({
      id: o._id.toHexString(),
      listingId: o.listingId,
      listingTitle: o.listingTitle,
      listingImage: o.listingImage,
      amount: o.amount,
      status: o.status,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
    })),
    monthlyRevenue: fillMonthlySeries(months, orderData?.monthlyRevenue ?? []),
    monthlyOrders: fillMonthlySeries(months, orderData?.monthlyOrders ?? []),
  };
}

export async function getAdminAnalytics() {
  const users = getUsersCollection();
  const listings = getListingsCollection();
  const orders = getOrdersCollection();
  const sellerApps = getSellerApplicationsCollection();
  const { months, startDate } = getLast12Months();

  const [userFacets, listingFacets, orderFacets, appFacets] = await Promise.all([
    users
      .aggregate<{
        totalUsers: CountRow[];
        sellersByStatus: StatusCountRow[];
      }>([
        {
          $facet: {
            totalUsers: [{ $count: "count" }],
            sellersByStatus: [
              { $match: { role: "seller" } },
              { $group: { _id: "$sellerStatus", count: { $sum: 1 } } },
            ],
          },
        },
      ])
      .toArray(),
    listings
      .aggregate<{
        byStatus: StatusCountRow[];
        monthlyListings: MonthlyRow[];
        topCategories: Array<{
          categoryId: string;
          name: string;
          count: number;
        }>;
      }>([
        { $match: { isDeleted: { $ne: true } } },
        {
          $facet: {
            byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
            monthlyListings: [
              { $match: { createdAt: { $gte: startDate } } },
              {
                $group: {
                  _id: {
                    $dateToString: { format: "%Y-%m", date: "$createdAt" },
                  },
                  value: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
            topCategories: [
              { $group: { _id: "$categoryId", count: { $sum: 1 } } },
              { $sort: { count: -1 } },
              { $limit: 6 },
              {
                $addFields: {
                  catObjId: {
                    $convert: {
                      input: "$_id",
                      to: "objectId",
                      onError: null,
                      onNull: null,
                    },
                  },
                },
              },
              {
                $lookup: {
                  from: COLLECTIONS.CATEGORIES,
                  localField: "catObjId",
                  foreignField: "_id",
                  as: "catDoc",
                },
              },
              {
                $project: {
                  _id: 0,
                  categoryId: "$_id",
                  name: {
                    $ifNull: [
                      { $arrayElemAt: ["$catDoc.name", 0] },
                      "Uncategorized",
                    ],
                  },
                  count: 1,
                },
              },
            ],
          },
        },
      ])
      .toArray(),
    orders
      .aggregate<{
        totalOrders: CountRow[];
        totalRevenue: SumRow[];
        monthlyOrders: MonthlyRow[];
        monthlyRevenue: MonthlyRow[];
      }>([
        {
          $facet: {
            totalOrders: [{ $count: "count" }],
            totalRevenue: [
              { $match: REVENUE_MATCH },
              { $group: { _id: null, total: { $sum: "$amount" } } },
            ],
            monthlyOrders: [
              { $match: { createdAt: { $gte: startDate } } },
              {
                $group: {
                  _id: {
                    $dateToString: { format: "%Y-%m", date: "$createdAt" },
                  },
                  value: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
            monthlyRevenue: [
              {
                $match: {
                  ...REVENUE_MATCH,
                  createdAt: { $gte: startDate },
                },
              },
              {
                $group: {
                  _id: {
                    $dateToString: { format: "%Y-%m", date: "$createdAt" },
                  },
                  value: { $sum: "$amount" },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ])
      .toArray(),
    sellerApps
      .aggregate<{
        pendingCount: CountRow[];
        monthlyDecisions: Array<{
          _id: { month: string; status: string };
          count: number;
        }>;
      }>([
        {
          $facet: {
            pendingCount: [
              { $match: { status: "pending" } },
              { $count: "count" },
            ],
            monthlyDecisions: [
              {
                $match: {
                  status: { $in: ["approved", "rejected"] },
                  reviewedAt: { $gte: startDate },
                },
              },
              {
                $group: {
                  _id: {
                    month: {
                      $dateToString: { format: "%Y-%m", date: "$reviewedAt" },
                    },
                    status: "$status",
                  },
                  count: { $sum: 1 },
                },
              },
              { $sort: { "_id.month": 1 } },
            ],
          },
        },
      ])
      .toArray(),
  ]);

  const userData = userFacets[0];
  const listingData = listingFacets[0];
  const orderData = orderFacets[0];
  const appData = appFacets[0];

  const sellerStatusMap = new Map(
    (userData?.sellersByStatus ?? []).map((s) => [s._id ?? "unknown", s.count]),
  );

  const decisionMap = new Map<string, { approved: number; rejected: number }>();
  for (const row of appData?.monthlyDecisions ?? []) {
    const entry = decisionMap.get(row._id.month) ?? { approved: 0, rejected: 0 };
    if (row._id.status === "approved") entry.approved = row.count;
    if (row._id.status === "rejected") entry.rejected = row.count;
    decisionMap.set(row._id.month, entry);
  }

  const monthlySellerAppTrend = months.map((month) => ({
    month,
    approved: decisionMap.get(month)?.approved ?? 0,
    rejected: decisionMap.get(month)?.rejected ?? 0,
  }));

  return {
    totalUsers: userData?.totalUsers[0]?.count ?? 0,
    sellers: {
      pending: sellerStatusMap.get("pending") ?? 0,
      approved: sellerStatusMap.get("approved") ?? 0,
      rejected: sellerStatusMap.get("rejected") ?? 0,
    },
    listingsByStatus: normalizeListingStatusCounts(listingData?.byStatus ?? []),
    totalOrders: orderData?.totalOrders[0]?.count ?? 0,
    totalRevenue: orderData?.totalRevenue[0]?.total ?? 0,
    monthlyListingTrend: fillMonthlySeries(
      months,
      listingData?.monthlyListings ?? [],
    ),
    monthlyOrderTrend: fillMonthlySeries(
      months,
      orderData?.monthlyOrders ?? [],
    ),
    monthlyRevenue: fillMonthlySeries(months, orderData?.monthlyRevenue ?? []),
    topCategories: listingData?.topCategories ?? [],
    pendingSellerApplications: appData?.pendingCount[0]?.count ?? 0,
    monthlySellerAppTrend,
  };
}
