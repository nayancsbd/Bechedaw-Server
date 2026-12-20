import { toNodeHandler } from "better-auth/node";
import { createApp } from "./app.js";
import { initAuth } from "./config/auth.js";
import { closeDB, connectDB, ensureIndexes } from "./config/db.js";
import { env } from "./config/env.js";

async function startServer() {
  const { db, client } = await connectDB();
  await ensureIndexes(db);
  const auth = initAuth(db, client);

  const app = createApp({
    authHandler: toNodeHandler(auth),
  });

  const server = app.listen(env.PORT, () => {
    console.log(
      `[bechedaw-server] running on http://localhost:${env.PORT} (${env.NODE_ENV})`,
    );
  });

  const shutdown = (signal: string) => {
    console.log(`[bechedaw-server] ${signal} received, shutting down...`);
    server.close((err) => {
      closeDB()
        .catch((dbErr) => {
          console.error("[bechedaw-server] error closing MongoDB:", dbErr);
        })
        .finally(() => {
          if (err) {
            console.error("[bechedaw-server] error during shutdown:", err);
            process.exit(1);
          }
          process.exit(0);
        });
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((err) => {
  console.error(
    "[bechedaw-server] failed to start:",
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
});
