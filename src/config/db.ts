import { MongoClient, type Collection, type Db } from "mongodb";
import { env, requireEnv } from "./env.js";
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

let mongoClient: MongoClient | null = null;
let database: Db | null = null;

export interface DatabaseConnection {
  client: MongoClient;
  db: Db;
}

export async function connectDB(): Promise<DatabaseConnection> {
  if (mongoClient && database) {
    return { client: mongoClient, db: database };
  }

  const uri = requireEnv("MONGODB_URI");
  const client = new MongoClient(uri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10_000,
  });

  await client.connect();
  const db = client.db(env.DB_NAME);

  // Verify connectivity immediately so startup fails fast on bad credentials/URI
  await db.command({ ping: 1 });

  mongoClient = client;
  database = db;

  return { client, db };
}

export function getDB(): Db {
  if (!database) {
    throw new Error("Database not initialized. Call connectDB() first.");
  }
  return database;
}

export function getMongoClient(): MongoClient {
  if (!mongoClient) {
    throw new Error("MongoClient not initialized. Call connectDB() first.");
  }
  return mongoClient;
}

export async function closeDB(): Promise<void> {
  if (mongoClient) {
    await mongoClient.close();
    mongoClient = null;
    database = null;
  }
}

export interface AppCollections {
  users: Collection<UserDocument>;
  categories: Collection<CategoryDocument>;
  listings: Collection<ListingDocument>;
  orders: Collection<OrderDocument>;
  payments: Collection<PaymentDocument>;
  reviews: Collection<ReviewDocument>;
  notifications: Collection<NotificationDocument>;
  sellerApplications: Collection<SellerApplicationDocument>;
}

export function getCollections(dbInstance?: Db): AppCollections {
  const db = dbInstance ?? getDB();
  return {
    users: db.collection<UserDocument>(COLLECTIONS.USERS),
    categories: db.collection<CategoryDocument>(COLLECTIONS.CATEGORIES),
    listings: db.collection<ListingDocument>(COLLECTIONS.LISTINGS),
    orders: db.collection<OrderDocument>(COLLECTIONS.ORDERS),
    payments: db.collection<PaymentDocument>(COLLECTIONS.PAYMENTS),
    reviews: db.collection<ReviewDocument>(COLLECTIONS.REVIEWS),
    notifications: db.collection<NotificationDocument>(COLLECTIONS.NOTIFICATIONS),
    sellerApplications: db.collection<SellerApplicationDocument>(
      COLLECTIONS.SELLER_APPLICATIONS,
    ),
  };
}

export async function ensureIndexes(dbInstance?: Db): Promise<void> {
  const collections = getCollections(dbInstance);

  await Promise.all([
    collections.users.createIndex(
      { email: 1 },
      { unique: true, name: "users_email_unique" },
    ),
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
