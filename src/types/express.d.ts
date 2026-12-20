import type { SellerStatus, UserRole } from "./domain.js";

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  sellerStatus?: SellerStatus;
  isBanned: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
