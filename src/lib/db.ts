import { MongoClient, type Collection, type Db } from "mongodb";
import { env, requireEnv } from "../config/env.js";
import {
  COLLECTIONS,
  type CategoryDocument,
  type ListingDocument,
  type NotificationDocument,
  type OrderDocument,
  type PaymentDocument,
  type ReviewDocument,
  type SellerApplicationDocument,
  type UserDocument,
} from "../types/domain.js";

interface MongoCache {
  client: MongoClient | null;
  db: Db | null;
  connectPromise: Promise<DatabaseConnection> | null;
}

export interface DatabaseConnection {
  client: MongoClient;
  db: Db;
}

// Cache on globalThis so serverless/hot-reload invocations reuse one pool
const globalForMongo = globalThis as typeof globalThis & {
  __bechedawMongo?: MongoCache;
};

const cache: MongoCache =
  globalForMongo.__bechedawMongo ??
  (globalForMongo.__bechedawMongo = {
    client: null,
    db: null,
    connectPromise: null,
  });

export async function connectDB(): Promise<DatabaseConnection> {
  if (cache.client && cache.db) {
    return { client: cache.client, db: cache.db };
  }

  if (!cache.connectPromise) {
    const uri = requireEnv("MONGODB_URI");
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10_000,
    });

    cache.connectPromise = (async () => {
      try {
        await client.connect();
        const db = client.db(env.DB_NAME);
        await db.command({ ping: 1 });
        cache.client = client;
        cache.db = db;
        return { client, db };
      } catch (err) {
        cache.connectPromise = null;
        await client.close().catch(() => undefined);
        throw err;
      }
    })();
  }

  return cache.connectPromise;
}

export function getDB(): Db {
  if (!cache.db) {
    throw new Error("Database not initialized. Call connectDB() first.");
  }
  return cache.db;
}

export function getMongoClient(): MongoClient {
  if (!cache.client) {
    throw new Error("MongoClient not initialized. Call connectDB() first.");
  }
  return cache.client;
}

export async function closeDB(): Promise<void> {
  if (cache.client) {
    await cache.client.close();
  }
  cache.client = null;
  cache.db = null;
  cache.connectPromise = null;
}

// Typed collection getters
export function getUsersCollection(dbInstance?: Db): Collection<UserDocument> {
  return (dbInstance ?? getDB()).collection<UserDocument>(COLLECTIONS.USERS);
}

export function getCategoriesCollection(
  dbInstance?: Db,
): Collection<CategoryDocument> {
  return (dbInstance ?? getDB()).collection<CategoryDocument>(
    COLLECTIONS.CATEGORIES,
  );
}

export function getListingsCollection(
  dbInstance?: Db,
): Collection<ListingDocument> {
  return (dbInstance ?? getDB()).collection<ListingDocument>(
    COLLECTIONS.LISTINGS,
  );
}

export function getOrdersCollection(dbInstance?: Db): Collection<OrderDocument> {
  return (dbInstance ?? getDB()).collection<OrderDocument>(COLLECTIONS.ORDERS);
}

export function getPaymentsCollection(
  dbInstance?: Db,
): Collection<PaymentDocument> {
  return (dbInstance ?? getDB()).collection<PaymentDocument>(
    COLLECTIONS.PAYMENTS,
  );
}

export function getReviewsCollection(
  dbInstance?: Db,
): Collection<ReviewDocument> {
  return (dbInstance ?? getDB()).collection<ReviewDocument>(
    COLLECTIONS.REVIEWS,
  );
}

export function getSellerApplicationsCollection(
  dbInstance?: Db,
): Collection<SellerApplicationDocument> {
  return (dbInstance ?? getDB()).collection<SellerApplicationDocument>(
    COLLECTIONS.SELLER_APPLICATIONS,
  );
}

export function getNotificationsCollection(
  dbInstance?: Db,
): Collection<NotificationDocument> {
  return (dbInstance ?? getDB()).collection<NotificationDocument>(
    COLLECTIONS.NOTIFICATIONS,
  );
}

export interface AppCollections {
  users: Collection<UserDocument>;
  categories: Collection<CategoryDocument>;
  listings: Collection<ListingDocument>;
  orders: Collection<OrderDocument>;
  payments: Collection<PaymentDocument>;
  reviews: Collection<ReviewDocument>;
  sellerApplications: Collection<SellerApplicationDocument>;
  notifications: Collection<NotificationDocument>;
}

export function getCollections(dbInstance?: Db): AppCollections {
  const db = dbInstance ?? getDB();
  return {
    users: getUsersCollection(db),
    categories: getCategoriesCollection(db),
    listings: getListingsCollection(db),
    orders: getOrdersCollection(db),
    payments: getPaymentsCollection(db),
    reviews: getReviewsCollection(db),
    sellerApplications: getSellerApplicationsCollection(db),
    notifications: getNotificationsCollection(db),
  };
}

export async function ensureIndexes(dbInstance?: Db): Promise<void> {
  const collections = getCollections(dbInstance);

  await Promise.all([
    // Better Auth manages the unique index on users.email (`users_email_uidx`).
    // Creating a second index on `{ email: 1 }` with a different name triggers IndexOptionsConflict (85).
    collections.users.createIndex(
      { role: 1, sellerStatus: 1 },
      { name: "users_role_seller_status" },
    ),
    collections.categories.createIndex(
      { name: 1 },
      { unique: true, name: "categories_name_unique" },
    ),
    collections.listings.createIndex(
      { status: 1, isDeleted: 1, isFeatured: -1, createdAt: -1 },
      { name: "listings_public_browse" },
    ),
    collections.listings.createIndex(
      { title: "text", description: "text" },
      { name: "listings_text_search" },
    ),
    collections.listings.createIndex(
      { price: 1 },
      { name: "listings_price" },
    ),
    collections.listings.createIndex(
      { location: 1 },
      { name: "listings_location" },
    ),
    collections.listings.createIndex(
      { views: -1 },
      { name: "listings_views" },
    ),
    collections.listings.createIndex(
      { createdAt: -1 },
      { name: "listings_created_at" },
    ),
    collections.listings.createIndex(
      { sellerId: 1, isDeleted: 1, createdAt: -1 },
      { name: "listings_by_seller" },
    ),
    collections.listings.createIndex(
      { categoryId: 1, status: 1, isDeleted: 1 },
      { name: "listings_by_category" },
    ),
    collections.orders.createIndex(
      { buyerId: 1, createdAt: -1 },
      { name: "orders_by_buyer" },
    ),
    collections.orders.createIndex(
      { sellerId: 1, createdAt: -1 },
      { name: "orders_by_seller" },
    ),
    collections.orders.createIndex(
      { listingId: 1, status: 1 },
      { name: "orders_by_listing_status" },
    ),
    collections.payments.createIndex(
      { transactionId: 1 },
      { unique: true, name: "payments_transaction_unique" },
    ),
    collections.payments.createIndex(
      { orderId: 1 },
      {
        unique: true,
        partialFilterExpression: { status: "paid" },
        name: "payments_one_paid_per_order",
      },
    ),
    collections.payments.createIndex(
      { orderId: 1, status: 1 },
      { name: "payments_by_order_status" },
    ),
    collections.reviews.createIndex(
      { orderId: 1 },
      { unique: true, name: "reviews_order_unique" },
    ),
    collections.reviews.createIndex(
      { sellerId: 1, createdAt: -1 },
      { name: "reviews_by_seller" },
    ),
    collections.notifications.createIndex(
      { userId: 1, isRead: 1, createdAt: -1 },
      { name: "notifications_by_user" },
    ),
    collections.sellerApplications.createIndex(
      { userId: 1, status: 1 },
      { name: "seller_apps_by_user_status" },
    ),
  ]);
}
