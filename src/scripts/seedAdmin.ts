import { requireEnv } from "../config/env.js";
import { initAuth, validatePasswordPolicy } from "../lib/auth.js";
import {
  closeDB,
  connectDB,
  ensureIndexes,
  getUsersCollection,
} from "../lib/db.js";

async function seedAdmin() {
  const adminName = requireEnv("ADMIN_NAME");
  const adminEmail = requireEnv("ADMIN_EMAIL").toLowerCase();
  const adminPassword = requireEnv("ADMIN_PASSWORD");

  const passwordError = validatePasswordPolicy(adminPassword);
  if (passwordError) {
    throw new Error(`Invalid ADMIN_PASSWORD: ${passwordError}`);
  }

  const { db, client } = await connectDB();
  await ensureIndexes(db);
  const auth = initAuth(db, client);
  const users = getUsersCollection(db);

  const existing = await users.findOne({ email: adminEmail });

  if (!existing) {
    await auth.api.signUpEmail({
      body: {
        name: adminName,
        email: adminEmail,
        password: adminPassword,
      },
    });
    console.log(`[seed:admin] created admin account for ${adminEmail}`);
  } else {
    console.log(
      `[seed:admin] account ${adminEmail} already exists; ensuring admin role`,
    );
  }

  await users.updateOne(
    { email: adminEmail },
    {
      $set: {
        role: "admin",
        emailVerified: true,
        isBanned: false,
        updatedAt: new Date(),
      },
      $unset: {
        sellerStatus: "",
      },
    },
  );

  console.log(`[seed:admin] done (${adminEmail} is admin).`);
}

seedAdmin()
  .catch((err) => {
    console.error(
      "[seed:admin] failed:",
      err instanceof Error ? err.message : err,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
