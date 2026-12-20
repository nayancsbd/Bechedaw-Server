import {
  closeDB,
  connectDB,
  ensureIndexes,
  getCategoriesCollection,
} from "../lib/db.js";

const SEED_CATEGORIES = [
  {
    name: "Electronics",
    description:
      "Pre-owned laptops, audio gear, cameras, monitors, and everyday gadgets.",
    image:
      "https://images.unsplash.com/photo-1498049794561-7780e7231661?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Furniture",
    description:
      "Quality second-hand sofas, desks, chairs, tables, and home storage.",
    image:
      "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Vehicles",
    description:
      "Used cars, motorcycles, bicycles, scooters, and verified accessories.",
    image:
      "https://images.unsplash.com/photo-1494976388531-d1058494cdd8?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Books",
    description:
      "Academic textbooks, fiction, non-fiction, comics, and collector editions.",
    image:
      "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Fashion",
    description:
      "Gently used clothing, footwear, watches, bags, and seasonal accessories.",
    image:
      "https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Home Appliances",
    description:
      "Tested refrigerators, washing machines, microwaves, and kitchen tools.",
    image:
      "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Sports",
    description:
      "Fitness gear, cricket and football kits, cycles, and outdoor equipment.",
    image:
      "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Mobiles",
    description:
      "Pre-owned smartphones, tablets, smartwatches, chargers, and cases.",
    image:
      "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=80",
  },
] as const;

async function seedCategories() {
  const { db } = await connectDB();
  await ensureIndexes(db);
  const categories = getCategoriesCollection(db);

  let created = 0;
  let existing = 0;

  for (const cat of SEED_CATEGORIES) {
    const result = await categories.updateOne(
      { name: cat.name },
      {
        $setOnInsert: {
          name: cat.name,
          description: cat.description,
          image: cat.image,
          isActive: true,
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );

    if (result.upsertedCount > 0) {
      created++;
    } else {
      existing++;
    }
  }

  console.log(
    `[seed:categories] done (${created} created, ${existing} already existed).`,
  );
}

seedCategories()
  .catch((err) => {
    console.error(
      "[seed:categories] failed:",
      err instanceof Error ? err.message : err,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
