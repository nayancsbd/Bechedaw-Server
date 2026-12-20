import { toNodeHandler } from "better-auth/node";
import type { Express, Request, Response } from "express";
import { createApp } from "./app.js";
import { initAuth } from "./lib/auth.js";
import { connectDB, ensureIndexes } from "./lib/db.js";

const globalForApp = globalThis as typeof globalThis & {
  __bechedawAppPromise?: Promise<Express>;
};

async function getInitializedApp(): Promise<Express> {
  if (!globalForApp.__bechedawAppPromise) {
    globalForApp.__bechedawAppPromise = (async () => {
      const { db, client } = await connectDB();
      await ensureIndexes(db);
      const auth = initAuth(db, client);
      return createApp({
        authHandler: toNodeHandler(auth),
      });
    })().catch((err) => {
      globalForApp.__bechedawAppPromise = undefined;
      throw err;
    });
  }
  return globalForApp.__bechedawAppPromise;
}

export default async function handler(
  req: Request,
  res: Response,
): Promise<void> {
  const app = await getInitializedApp();
  app(req, res);
}
