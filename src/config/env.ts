import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const optionalString = z
  .string()
  .optional()
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined));

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),

  // MongoDB (validated strictly via requireEnv when DB initializes in S2)
  MONGODB_URI: optionalString,
  DB_NAME: z.string().min(1).default("bechedaw"),

  // Better Auth (validated strictly in S2)
  BETTER_AUTH_SECRET: optionalString,
  BETTER_AUTH_URL: z
    .string()
    .url()
    .optional()
    .or(z.literal("").transform(() => undefined)),

  // Google OAuth (optional)
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,

  // Stripe (validated strictly in S12)
  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  STRIPE_CURRENCY: z.string().min(3).max(3).default("usd"),
  STRIPE_BDT_PER_USD: z.coerce.number().positive().default(120),

  // ImgBB (validated strictly in S4)
  IMGBB_API_KEY: optionalString,

  // Google Gemini (validated strictly in S16)
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.string().min(1).default("gemini-2.5-flash"),

  // Initial Admin Seed (validated strictly in S2 seed script)
  ADMIN_NAME: optionalString,
  ADMIN_EMAIL: z
    .string()
    .email()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  ADMIN_PASSWORD: optionalString,
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("\n");
  console.error(`Invalid environment variables:\n${details}`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;

export function requireEnv<K extends keyof Env>(key: K): NonNullable<Env[K]> {
  const value = env[key];
  if (value === undefined || value === null || value === "") {
    throw new Error(`Missing required environment variable: ${String(key)}`);
  }
  return value as NonNullable<Env[K]>;
}
