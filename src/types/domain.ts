import type { ObjectId } from "mongodb";

export const USER_ROLES = ["admin", "user", "seller"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const SELLER_STATUSES = ["pending", "approved", "rejected"] as const;
export type SellerStatus = (typeof SELLER_STATUSES)[number];

export const LISTING_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "sold",
  "active",
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const LISTING_CONDITIONS = [
  "new",
  "like-new",
  "used",
  "refurbished",
] as const;
export type ListingCondition = (typeof LISTING_CONDITIONS)[number];

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_PAYMENT_STATUSES = [
  "unpaid",
  "paid",
  "failed",
  "refunded",
] as const;
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const COLLECTIONS = {
  USERS: "users",
  CATEGORIES: "categories",
  LISTINGS: "listings",
  ORDERS: "orders",
  PAYMENTS: "payments",
  REVIEWS: "reviews",
  NOTIFICATIONS: "notifications",
  SELLER_APPLICATIONS: "sellerApplications",
} as const;

export interface UserDocument {
  _id?: ObjectId;
  id?: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  image?: string | null;
  profileImage?: string;
  phone?: string;
  address?: string;
  role: UserRole;
  sellerStatus?: SellerStatus | null;
  businessName?: string;
  businessDescription?: string;
  isBanned: boolean;
  wishlist: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryDocument {
  _id?: ObjectId;
  name: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: Date;
}

export interface ListingDocument {
  _id?: ObjectId;
  title: string;
  description: string;
  images: string[];
  price: number;
  categoryId: string;
  condition: ListingCondition;
  location: string;
  sellerId: string;
  status: ListingStatus;
  isFeatured: boolean;
  views: number;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ShippingAddress {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  at: Date;
  note?: string;
  changedBy?: string;
}

export interface OrderDocument {
  _id?: ObjectId;
  buyerId: string;
  sellerId: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  listingPrice: number;
  amount: number;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  shippingAddress: ShippingAddress;
  statusHistory: OrderStatusHistoryEntry[];
  refundRequested: boolean;
  refundReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentDocument {
  _id?: ObjectId;
  orderId: string;
  transactionId: string;
  amount: number;
  method: string;
  status: PaymentStatus;
  gatewayResponse?: Record<string, unknown>;
  createdAt: Date;
}

export interface ReviewDocument {
  _id?: ObjectId;
  orderId: string;
  reviewerId: string;
  sellerId: string;
  listingId: string;
  rating: number;
  comment: string;
  createdAt: Date;
}

export interface NotificationDocument {
  _id?: ObjectId;
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  createdAt: Date;
}

export interface SellerApplicationDocument {
  _id?: ObjectId;
  userId: string;
  businessName: string;
  businessDescription: string;
  nidOrDocument: string;
  status: SellerStatus;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
}
