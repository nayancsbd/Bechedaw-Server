import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import type { Db, MongoClient } from "mongodb";
import { env, requireEnv } from "./env.js";
import { COLLECTIONS, type SellerApplicationDocument } from "../types/domain.js";

function buildAuth(db: Db, client: MongoClient) {
  const secret = requireEnv("BETTER_AUTH_SECRET");
  const baseURL = requireEnv("BETTER_AUTH_URL");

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
      minPasswordLength: 8,
    },
    ...(socialProviders ? { socialProviders } : {}),
    user: {
      modelName: COLLECTIONS.USERS,
      additionalFields: {
        profileImage: {
          type: "string",
          required: false,
          defaultValue: "",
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
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: false,
        },
        sellerStatus: {
          type: "string",
          required: false,
          input: false,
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
    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            const body = ctx?.body as Record<string, unknown> | undefined;
            // Never trust client-sent role or sellerStatus. Only a literal
            // intent === "seller" during sign-up may create a pending seller.
            const wantsToSell = body?.intent === "seller";

            return {
              data: {
                ...user,
                role: wantsToSell ? "seller" : "user",
                sellerStatus: wantsToSell ? "pending" : undefined,
                profileImage:
                  typeof user.image === "string" && user.image.length > 0
                    ? user.image
                    : "",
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

            // Create an initial pending seller application only when registration
            // came with business details; otherwise the seller submits via /become-seller.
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
