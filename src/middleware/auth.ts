import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { requireEnv } from "../config/env.js";
import { getUsersCollection } from "../lib/db.js";
import { createHttpError } from "../lib/errors.js";
import type { UserRole } from "../types/domain.js";

let cachedJwksUrl: string | null = null;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getRemoteJWKS(baseURL: string) {
  const jwksUrl = `${baseURL.replace(/\/+$/, "")}/api/auth/jwks`;
  if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
    cachedJwksUrl = jwksUrl;
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
  }
  return cachedJwks;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") {
    return null;
  }

  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== "bearer" || !parts[1]) {
    return null;
  }

  return parts[1];
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      next(createHttpError.unauthorized("Missing or invalid Authorization header"));
      return;
    }

    const baseURL = requireEnv("BETTER_AUTH_URL").replace(/\/+$/, "");
    let sub: string | undefined;

    try {
      const { payload } = await jwtVerify(token, getRemoteJWKS(baseURL), {
        issuer: baseURL,
        audience: baseURL,
      });
      if (typeof payload.sub === "string" && payload.sub.trim().length > 0) {
        sub = payload.sub.trim();
      }
    } catch {
      next(createHttpError.unauthorized("Invalid or expired token"));
      return;
    }

    if (!sub) {
      next(createHttpError.unauthorized("Token missing subject claim"));
      return;
    }

    const users = getUsersCollection();
    const filter = ObjectId.isValid(sub)
      ? { $or: [{ _id: new ObjectId(sub) }, { id: sub }] }
      : { id: sub };

    const userDoc = await users.findOne(filter, {
      projection: { _id: 1, email: 1, role: 1, sellerStatus: 1, isBanned: 1 },
    });

    if (!userDoc) {
      next(createHttpError.unauthorized("User account not found"));
      return;
    }

    if (userDoc.isBanned) {
      next(
        createHttpError.forbidden(
          "Your account has been banned. Please contact support.",
        ),
      );
      return;
    }

    req.user = {
      id: userDoc._id ? userDoc._id.toHexString() : sub,
      email: userDoc.email,
      role: userDoc.role,
      sellerStatus: userDoc.sellerStatus ?? undefined,
      isBanned: Boolean(userDoc.isBanned),
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(createHttpError.unauthorized("Authentication required"));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(
        createHttpError.forbidden(
          "You do not have permission to perform this action",
        ),
      );
      return;
    }

    next();
  };
}

export function requireApprovedSeller(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    next(createHttpError.unauthorized("Authentication required"));
    return;
  }

  if (req.user.role !== "seller" || req.user.sellerStatus !== "approved") {
    next(createHttpError.forbidden("Seller account pending approval"));
    return;
  }

  next();
}

export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }

  try {
    const baseURL = requireEnv("BETTER_AUTH_URL").replace(/\/+$/, "");
    const { payload } = await jwtVerify(token, getRemoteJWKS(baseURL), {
      issuer: baseURL,
      audience: baseURL,
    });
    const sub =
      typeof payload.sub === "string" && payload.sub.trim().length > 0
        ? payload.sub.trim()
        : null;
    if (!sub) {
      next();
      return;
    }

    const users = getUsersCollection();
    const filter = ObjectId.isValid(sub)
      ? { $or: [{ _id: new ObjectId(sub) }, { id: sub }] }
      : { id: sub };
    const userDoc = await users.findOne(filter, {
      projection: { _id: 1, email: 1, role: 1, sellerStatus: 1, isBanned: 1 },
    });

    if (userDoc && !userDoc.isBanned) {
      req.user = {
        id: userDoc._id ? userDoc._id.toHexString() : sub,
        email: userDoc.email,
        role: userDoc.role,
        sellerStatus: userDoc.sellerStatus ?? undefined,
        isBanned: false,
      };
    }
  } catch {
  }

  next();
}
