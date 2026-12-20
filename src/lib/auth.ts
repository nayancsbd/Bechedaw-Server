import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { jwt } from "better-auth/plugins";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { env, requireEnv } from "../config/env.js";
import {
  COLLECTIONS,
  SELLER_STATUSES,
  USER_ROLES,
  type SellerApplicationDocument,
  type UserDocument,
} from "../types/domain.js";
import { getDB } from "./db.js";

const IMMUTABLE_USER_UPDATE_FIELDS = [
  "role",
  "sellerStatus",
  "isBanned",
  "wishlist",
  "email",
] as const;

const PASSWORD_MIN_LENGTH = 6;
const UPPERCASE_REGEX = /[A-Z]/;
const LOWERCASE_REGEX = /[a-z]/;

export function validatePasswordPolicy(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`;
  }
  if (!UPPERCASE_REGEX.test(password)) {
    return "Password must contain at least one uppercase letter";
  }
  if (!LOWERCASE_REGEX.test(password)) {
    return "Password must contain at least one lowercase letter";
  }
  return null;
}

/**
 * Deletes all Better Auth sessions for a user (used when banning a user).
 * Matches both ObjectId and string representations because @better-auth/mongo-adapter
 * stores foreign key references as ObjectId when possible.
 */
export async function revokeUserSessions(
  userId: string,
  dbInstance?: Db,
): Promise<number> {
  const db = dbInstance ?? getDB();
  const candidates: Array<string | ObjectId> = [userId];
  if (ObjectId.isValid(userId)) {
    candidates.push(new ObjectId(userId));
  }

  const result = await db
    .collection("session")
    .deleteMany({ userId: { $in: candidates } });
  return result.deletedCount;
}

function buildAuth(db: Db, client: MongoClient) {
  const secret = requireEnv("BETTER_AUTH_SECRET");
  const baseURL = requireEnv("BETTER_AUTH_URL").replace(/\/+$/, "");

  const socialProviders =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
          },
        }
      : undefined;

  return betterAuth({
    secret,
    baseURL,
    basePath: "/api/auth",
    trustedOrigins: [env.CLIENT_URL],
    database: mongodbAdapter(db, {
      client,
    }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
    },
    ...(socialProviders ? { socialProviders } : {}),
    user: {
      modelName: COLLECTIONS.USERS,
      fields: {
        image: "profileImage",
      },
      additionalFields: {
        role: {
          type: [...USER_ROLES],
          required: false,
          defaultValue: "user",
          // Accepted only on sign-up so users can pick Buy ("user") or Sell ("seller");
          // user.create.before blocks "admin" and forces sellerStatus="pending" for sellers.
          // user.update.before blocks any later modification.
          input: true,
        },
        sellerStatus: {
          type: [...SELLER_STATUSES],
          required: false,
          input: false,
        },
        phone: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        address: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        businessName: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        businessDescription: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        isBanned: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
        wishlist: {
          type: "string[]",
          required: false,
          defaultValue: [],
          input: false,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Enforce password policy (min 6 chars, 1 uppercase, 1 lowercase)
        if (
          ctx.path === "/sign-up/email" ||
          ctx.path === "/change-password" ||
          ctx.path === "/reset-password"
        ) {
          const body = ctx.body as Record<string, unknown> | undefined;
          const passwordField =
            ctx.path === "/sign-up/email" ? body?.password : body?.newPassword;
          if (typeof passwordField === "string") {
            const error = validatePasswordPolicy(passwordField);
            if (error) {
              throw APIError.fromStatus("BAD_REQUEST", { message: error });
            }
          }
        }

        // Prevent users from changing restricted fields via /update-user
        // (even fields with input: false that Better Auth would otherwise silently drop)
        if (ctx.path === "/update-user") {
          const body = ctx.body as Record<string, unknown> | undefined;
          if (body) {
            const attempted = IMMUTABLE_USER_UPDATE_FIELDS.filter(
              (field) =>
                Object.prototype.hasOwnProperty.call(body, field) &&
                body[field] !== undefined,
            );
            if (attempted.length > 0) {
              throw APIError.fromStatus("FORBIDDEN", {
                message: `Cannot modify restricted field(s): ${attempted.join(", ")}`,
              });
            }
          }
        }

        // Prevent banned users from creating new sessions via email/password sign-in
        if (ctx.path === "/sign-in/email") {
          const body = ctx.body as Record<string, unknown> | undefined;
          if (typeof body?.email === "string") {
            const existing = await db
              .collection<UserDocument>(COLLECTIONS.USERS)
              .findOne(
                { email: body.email.trim().toLowerCase() },
                { projection: { isBanned: 1 } },
              );
            if (existing?.isBanned) {
              throw APIError.fromStatus("FORBIDDEN", {
                message: "Your account has been banned. Please contact support.",
              });
            }
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            const body = ctx?.body as Record<string, unknown> | undefined;
            const userRecord = user as Record<string, unknown>;
            const requestedRole =
              body?.role === "seller" ||
              body?.intent === "seller" ||
              userRecord.role === "seller"
                ? "seller"
                : "user";

            // Never allow role "admin" from sign-up.
            // If signing up as "seller", force sellerStatus = "pending"; otherwise role = "user".
            return {
              data: {
                ...user,
                role: requestedRole,
                sellerStatus: requestedRole === "seller" ? "pending" : undefined,
                isBanned: false,
                wishlist: [],
              },
            };
          },
          after: async (user) => {
            const typedUser = user as Record<string, unknown>;
            if (
              typedUser.role !== "seller" ||
              typedUser.sellerStatus !== "pending"
            ) {
              return;
            }

            const userId = String(user.id);
            const businessName =
              typeof typedUser.businessName === "string"
                ? typedUser.businessName.trim()
                : "";
            const businessDescription =
              typeof typedUser.businessDescription === "string"
                ? typedUser.businessDescription.trim()
                : "";

            // Create an initial pending seller application when business details were provided
            if (!businessName && !businessDescription) {
              return;
            }

            const sellerApps = db.collection<SellerApplicationDocument>(
              COLLECTIONS.SELLER_APPLICATIONS,
            );
            const existing = await sellerApps.findOne({
              userId,
              status: "pending",
            });
            if (existing) return;

            await sellerApps.insertOne({
              userId,
              businessName: businessName || `${user.name}'s Store`,
              businessDescription,
              nidOrDocument: "",
              status: "pending",
              createdAt: new Date(),
            });
          },
        },
        update: {
          before: async (data) => {
            const updates = data as Record<string, unknown>;
            const attempted = IMMUTABLE_USER_UPDATE_FIELDS.filter((field) =>
              Object.prototype.hasOwnProperty.call(updates, field) &&
              updates[field] !== undefined,
            );

            if (attempted.length > 0) {
              throw APIError.fromStatus("FORBIDDEN", {
                message: `Cannot modify restricted field(s): ${attempted.join(", ")}`,
              });
            }

            return { data };
          },
          after: async (user) => {
            const typedUser = user as Record<string, unknown>;
            if (typedUser.isBanned === true && user.id) {
              await revokeUserSessions(String(user.id), db);
            }
          },
        },
      },
    },
    plugins: [
      jwt({
        jwt: {
          issuer: baseURL,
          audience: baseURL,
          expirationTime: "1h",
          definePayload: ({ user }) => {
            const u = user as Record<string, unknown>;
            return {
              email: user.email,
              name: user.name,
              role: typeof u.role === "string" ? u.role : "user",
              sellerStatus:
                typeof u.sellerStatus === "string" ? u.sellerStatus : null,
              isBanned: Boolean(u.isBanned),
            };
          },
        },
      }),
    ],
    advanced: {
      cookiePrefix: "bechedaw",
      useSecureCookies: env.NODE_ENV === "production",
      defaultCookieAttributes: {
        sameSite: "lax",
      },
    },
  });
}

export type AuthInstance = ReturnType<typeof buildAuth>;

let authInstance: AuthInstance | null = null;

export function initAuth(db: Db, client: MongoClient): AuthInstance {
  if (!authInstance) {
    authInstance = buildAuth(db, client);
  }
  return authInstance;
}

export function getAuth(): AuthInstance {
  if (!authInstance) {
    throw new Error("Auth not initialized. Call initAuth(db, client) first.");
  }
  return authInstance;
}
