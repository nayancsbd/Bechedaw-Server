import { ObjectId } from "mongodb";
import { requireEnv } from "../config/env.js";
import { initAuth, validatePasswordPolicy } from "../lib/auth.js";
import {
  closeDB,
  connectDB,
  ensureIndexes,
  getCategoriesCollection,
  getListingsCollection,
  getOrdersCollection,
  getPaymentsCollection,
  getReviewsCollection,
  getSellerApplicationsCollection,
  getUsersCollection,
} from "../lib/db.js";
import type {
  ListingCondition,
  ListingStatus,
  SellerStatus,
  UserRole,
} from "../types/domain.js";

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

interface DemoUserSpec {
  key: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  sellerStatus?: SellerStatus;
  businessName?: string;
  businessDescription?: string;
  phone: string;
  address: string;
  profileImage: string;
}

interface DemoListingSpec {
  title: string;
  description: string;
  category: string;
  condition: ListingCondition;
  price: number;
  location: "Dhaka" | "Chattogram" | "Sylhet" | "Khulna";
  sellerKey: "seller1" | "seller2";
  status: ListingStatus;
  isFeatured: boolean;
  views: number;
  image: string;
  daysAgo: number;
}

const DEMO_USERS: DemoUserSpec[] = [
  {
    key: "seller1",
    name: "Rafiq Hasan",
    email: "seller1@bechedaw.demo",
    password: "DemoSeller1",
    role: "seller",
    sellerStatus: "approved",
    businessName: "TechHaven Dhaka",
    businessDescription: "Verified seller specializing in tested laptops, phones, and audio gear.",
    phone: "01711000101",
    address: "Banani, Dhaka",
    profileImage: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80",
  },
  {
    key: "seller2",
    name: "Nusrat Jahan",
    email: "seller2@bechedaw.demo",
    password: "DemoSeller1",
    role: "seller",
    sellerStatus: "approved",
    businessName: "Craft & Home BD",
    businessDescription: "Curated pre-owned furniture, books, fashion, and home essentials.",
    phone: "01811000102",
    address: "Nasirabad, Chattogram",
    profileImage: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=400&q=80",
  },
  {
    key: "pendingSeller",
    name: "Tariq Ahmed",
    email: "pending@bechedaw.demo",
    password: "DemoSeller1",
    role: "seller",
    sellerStatus: "pending",
    businessName: "Sylhet Gadgets Hub",
    businessDescription: "Applying to list refurbished smartphones and accessories.",
    phone: "01911000103",
    address: "Zindabazar, Sylhet",
    profileImage: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=80",
  },
  {
    key: "buyer1",
    name: "Ayesha Rahman",
    email: "buyer1@bechedaw.demo",
    password: "DemoBuyer1",
    role: "user",
    phone: "01722000201",
    address: "Dhanmondi, Dhaka",
    profileImage: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=400&q=80",
  },
  {
    key: "buyer2",
    name: "Tanvir Karim",
    email: "buyer2@bechedaw.demo",
    password: "DemoBuyer1",
    role: "user",
    phone: "01822000202",
    address: "GEC Circle, Chattogram",
    profileImage: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=400&q=80",
  },
  {
    key: "buyer3",
    name: "Farhana Islam",
    email: "buyer3@bechedaw.demo",
    password: "DemoBuyer1",
    role: "user",
    phone: "01922000203",
    address: "Sonadanga, Khulna",
    profileImage: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=80",
  },
];

const DEMO_LISTINGS: DemoListingSpec[] = [
  {
    title: "MacBook Air M1 256GB (Space Gray)",
    description: "Lightly used MacBook Air M1 with 94% battery health, original charger, and clean screen.",
    category: "Electronics",
    condition: "like-new",
    price: 74500,
    location: "Dhaka",
    sellerKey: "seller1",
    status: "approved",
    isFeatured: true,
    views: 312,
    image: "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=800&q=80",
    daysAgo: 28,
  },
  {
    title: "Sony WH-1000XM4 Noise Cancelling Headphones",
    description: "Excellent ANC headphones with carrying case and USB-C cable. Minimal wear on earpads.",
    category: "Electronics",
    condition: "like-new",
    price: 18500,
    location: "Dhaka",
    sellerKey: "seller1",
    status: "approved",
    isFeatured: true,
    views: 215,
    image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80",
    daysAgo: 22,
  },
  {
    title: "Dell 24-inch IPS Full HD Monitor",
    description: "Color-accurate IPS display, great for programming and design work. HDMI cable included.",
    category: "Electronics",
    condition: "used",
    price: 11200,
    location: "Chattogram",
    sellerKey: "seller1",
    status: "approved",
    isFeatured: false,
    views: 98,
    image: "https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=800&q=80",
    daysAgo: 18,
  },
  {
    title: "iPhone 13 128GB Midnight",
    description: "Unlocked iPhone 13 with 88% battery health, no scratches, box and original cable available.",
    category: "Mobiles",
    condition: "like-new",
    price: 54000,
    location: "Dhaka",
    sellerKey: "seller1",
    status: "approved",
    isFeatured: true,
    views: 420,
    image: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=80",
    daysAgo: 15,
  },
  {
    title: "Samsung Galaxy A54 5G (Refurbished)",
    description: "Professionally inspected Galaxy A54 5G with fresh screen protector and 8GB RAM.",
    category: "Mobiles",
    condition: "refurbished",
    price: 27500,
    location: "Sylhet",
    sellerKey: "seller1",
    status: "approved",
    isFeatured: false,
    views: 154,
    image: "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=800&q=80",
    daysAgo: 12,
  },
  {
    title: "Apple Watch SE 2nd Gen 40mm",
    description: "Almost new smartwatch with sports band, magnetic charger, and full box.",
    category: "Mobiles",
    condition: "new",
    price: 24000,
    location: "Khulna",
    sellerKey: "seller1",
    status: "approved",
    isFeatured: false,
    views: 87,
    image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80",
    daysAgo: 10,
  },
  {
    title: "Modern 3-Seater Fabric Sofa",
    description: "Comfortable teal-accented fabric sofa in clean smoke-free home. Pickup from Nasirabad.",
    category: "Furniture",
    condition: "used",
    price: 19500,
    location: "Chattogram",
    sellerKey: "seller2",
    status: "approved",
    isFeatured: true,
    views: 263,
    image: "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80",
    daysAgo: 25,
  },
  {
    title: "Solid Wood Study Desk",
    description: "Sturdy oak-finish study desk with two side drawers. Ideal for home office setup.",
    category: "Furniture",
    condition: "like-new",
    price: 8200,
    location: "Dhaka",
    sellerKey: "seller2",
    status: "approved",
    isFeatured: false,
    views: 132,
    image: "https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=800&q=80",
    daysAgo: 14,
  },
  {
    title: "Ergonomic Mesh Office Chair",
    description: "Adjustable lumbar support, breathable mesh back, smooth wheels. Lightly used 6 months.",
    category: "Furniture",
    condition: "like-new",
    price: 6800,
    location: "Sylhet",
    sellerKey: "seller2",
    status: "approved",
    isFeatured: false,
    views: 119,
    image: "https://images.unsplash.com/photo-1580480055273-228ff5388ef8?auto=format&fit=crop&w=800&q=80",
    daysAgo: 9,
  },
  {
    title: "Giant Escape 3 Hybrid Bicycle",
    description: "21-speed aluminum frame commuter bike, freshly serviced brakes and tires.",
    category: "Vehicles",
    condition: "used",
    price: 22000,
    location: "Dhaka",
    sellerKey: "seller1",
    status: "approved",
    isFeatured: true,
    views: 290,
    image: "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=800&q=80",
    daysAgo: 20,
  },
  {
    title: "Yamaha Helmet Full Face Matte Black",
    description: "DOT-certified full-face helmet, barely used, scratch-free visor.",
    category: "Vehicles",
    condition: "new",
    price: 3800,
    location: "Khulna",
    sellerKey: "seller1",
    status: "approved",
    isFeatured: false,
    views: 64,
    image: "https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80",
    daysAgo: 8,
  },
  {
    title: "Clean Code + Pragmatic Programmer Bundle",
    description: "Two classic software engineering books in crisp paperback condition with no markings.",
    category: "Books",
    condition: "like-new",
    price: 1200,
    location: "Dhaka",
    sellerKey: "seller2",
    status: "approved",
    isFeatured: false,
    views: 175,
    image: "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=800&q=80",
    daysAgo: 17,
  },
  {
    title: "Classic Leather Messenger Bag",
    description: "Genuine brown leather laptop bag fitting up to 15-inch notebooks. Strong brass buckles.",
    category: "Fashion",
    condition: "like-new",
    price: 3400,
    location: "Chattogram",
    sellerKey: "seller2",
    status: "approved",
    isFeatured: false,
    views: 108,
    image: "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&q=80",
    daysAgo: 11,
  },
  {
    title: "Canvas Running Sneakers (EU 42)",
    description: "Brand new unworn lightweight sneakers in original box. Clean minimalist style.",
    category: "Fashion",
    condition: "new",
    price: 2600,
    location: "Sylhet",
    sellerKey: "seller2",
    status: "approved",
    isFeatured: false,
    views: 79,
    image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=80",
    daysAgo: 7,
  },
  {
    title: "Philips Air Fryer 4.1L (Refurbished)",
    description: "Rapid Air digital air fryer, professionally cleaned and tested with warranty receipt.",
    category: "Home Appliances",
    condition: "refurbished",
    price: 7800,
    location: "Dhaka",
    sellerKey: "seller2",
    status: "approved",
    isFeatured: true,
    views: 204,
    image: "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=800&q=80",
    daysAgo: 16,
  },
  {
    title: "Adjustable Dumbbell Set (20kg Pair)",
    description: "Cast-iron adjustable plates with secure spin-lock collars. Great for home workouts.",
    category: "Sports",
    condition: "used",
    price: 4500,
    location: "Khulna",
    sellerKey: "seller2",
    status: "approved",
    isFeatured: false,
    views: 112,
    image: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=800&q=80",
    daysAgo: 6,
  },
  {
    title: "Canon EOS M50 Mirrorless Kit",
    description: "Includes 15-45mm lens, extra battery, strap, and camera bag. Pending review.",
    category: "Electronics",
    condition: "like-new",
    price: 46000,
    location: "Dhaka",
    sellerKey: "seller1",
    status: "pending",
    isFeatured: false,
    views: 0,
    image: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=800&q=80",
    daysAgo: 3,
  },
  {
    title: "Wooden Bookshelf 5-Tier",
    description: "Minimalist solid teak finish bookshelf for living room or study. Pending review.",
    category: "Furniture",
    condition: "used",
    price: 5200,
    location: "Chattogram",
    sellerKey: "seller2",
    status: "pending",
    isFeatured: false,
    views: 0,
    image: "https://images.unsplash.com/photo-1594620302200-9a762244a156?auto=format&fit=crop&w=800&q=80",
    daysAgo: 2,
  },
  {
    title: "English Willow Cricket Bat (Grade 2)",
    description: "Well-knocked bat with crisp edge and fresh grip. Pending review.",
    category: "Sports",
    condition: "used",
    price: 6400,
    location: "Sylhet",
    sellerKey: "seller2",
    status: "pending",
    isFeatured: false,
    views: 0,
    image: "https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=800&q=80",
    daysAgo: 2,
  },
  {
    title: "Espresso Coffee Maker Compact",
    description: "15-bar home espresso machine with steam wand, gently used. Pending review.",
    category: "Home Appliances",
    condition: "like-new",
    price: 9600,
    location: "Khulna",
    sellerKey: "seller2",
    status: "pending",
    isFeatured: false,
    views: 0,
    image: "https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=800&q=80",
    daysAgo: 1,
  },
  {
    title: "Keychron K2 Mechanical Keyboard",
    description: "Hot-swappable wireless mechanical keyboard with brown switches and RGB backlight.",
    category: "Electronics",
    condition: "like-new",
    price: 7200,
    location: "Dhaka",
    sellerKey: "seller1",
    status: "sold",
    isFeatured: false,
    views: 198,
    image: "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=800&q=80",
    daysAgo: 45,
  },
  {
    title: "Minimalist Ceramic Table Lamp",
    description: "Warm ambient bedside lamp with linen shade and wooden base.",
    category: "Furniture",
    condition: "new",
    price: 2200,
    location: "Chattogram",
    sellerKey: "seller2",
    status: "sold",
    isFeatured: false,
    views: 141,
    image: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=80",
    daysAgo: 38,
  },
  {
    title: "Atomic Habits Hardcover Edition",
    description: "Clean hardcover copy of James Clear's bestseller, read once.",
    category: "Books",
    condition: "like-new",
    price: 650,
    location: "Sylhet",
    sellerKey: "seller2",
    status: "sold",
    isFeatured: false,
    views: 166,
    image: "https://images.unsplash.com/photo-1544947950-fa07a98d237f?auto=format&fit=crop&w=800&q=80",
    daysAgo: 32,
  },
  {
    title: "JBL Flip 6 Bluetooth Speaker",
    description: "Waterproof portable speaker with deep bass and 12-hour battery life.",
    category: "Electronics",
    condition: "refurbished",
    price: 8900,
    location: "Khulna",
    sellerKey: "seller1",
    status: "sold",
    isFeatured: false,
    views: 230,
    image: "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=800&q=80",
    daysAgo: 26,
  },
];

async function ensureUser(
  auth: ReturnType<typeof initAuth>,
  name: string,
  email: string,
  password: string,
  fields: {
    role: UserRole;
    sellerStatus?: SellerStatus;
    businessName?: string;
    businessDescription?: string;
    phone?: string;
    address?: string;
    profileImage?: string;
  },
) {
  const users = getUsersCollection();
  const normalized = email.toLowerCase();
  let existing = await users.findOne({ email: normalized });

  if (!existing) {
    await auth.api.signUpEmail({
      body: {
        name,
        email: normalized,
        password,
      },
    });
    existing = await users.findOne({ email: normalized });
  }

  if (!existing) {
    throw new Error(`Failed to create user ${normalized}`);
  }

  await users.updateOne(
    { _id: existing._id },
    {
      $set: {
        name,
        role: fields.role,
        emailVerified: true,
        isBanned: false,
        phone: fields.phone ?? "",
        address: fields.address ?? "",
        profileImage: fields.profileImage ?? "",
        businessName: fields.businessName ?? "",
        businessDescription: fields.businessDescription ?? "",
        updatedAt: new Date(),
        ...(fields.sellerStatus ? { sellerStatus: fields.sellerStatus } : {}),
      },
      ...(!fields.sellerStatus ? { $unset: { sellerStatus: "" } } : {}),
    },
  );

  return existing._id.toHexString();
}

async function seedDemo() {
  const adminName = requireEnv("ADMIN_NAME");
  const adminEmail = requireEnv("ADMIN_EMAIL").toLowerCase();
  const adminPassword = requireEnv("ADMIN_PASSWORD");

  const pwError = validatePasswordPolicy(adminPassword);
  if (pwError) {
    throw new Error(`Invalid ADMIN_PASSWORD: ${pwError}`);
  }

  const { db, client } = await connectDB();
  await ensureIndexes(db);
  const auth = initAuth(db, client);

  const categories = getCategoriesCollection(db);
  const listings = getListingsCollection(db);
  const orders = getOrdersCollection(db);
  const payments = getPaymentsCollection(db);
  const reviews = getReviewsCollection(db);
  const sellerApps = getSellerApplicationsCollection(db);

  await ensureUser(auth, adminName, adminEmail, adminPassword, {
    role: "admin",
  });

  const userIds = new Map<string, string>();
  for (const spec of DEMO_USERS) {
    const id = await ensureUser(auth, spec.name, spec.email, spec.password, {
      role: spec.role,
      sellerStatus: spec.sellerStatus,
      businessName: spec.businessName,
      businessDescription: spec.businessDescription,
      phone: spec.phone,
      address: spec.address,
      profileImage: spec.profileImage,
    });
    userIds.set(spec.key, id);

    if (spec.role === "seller" && spec.sellerStatus) {
      const existingApp = await sellerApps.findOne({ userId: id });
      if (!existingApp) {
        await sellerApps.insertOne({
          userId: id,
          businessName: spec.businessName ?? spec.name,
          businessDescription: spec.businessDescription ?? "",
          nidOrDocument:
            "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=800&q=80",
          status: spec.sellerStatus,
          ...(spec.sellerStatus === "approved"
            ? { reviewedAt: new Date() }
            : {}),
          createdAt: new Date(),
        });
      }
    }
  }

  const categoryIds = new Map<string, string>();
  for (const cat of SEED_CATEGORIES) {
    await categories.updateOne(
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
    const doc = await categories.findOne({ name: cat.name });
    if (doc) categoryIds.set(cat.name, doc._id.toHexString());
  }

  const listingIds = new Map<string, ObjectId>();
  const now = Date.now();

  for (const item of DEMO_LISTINGS) {
    const sellerId = userIds.get(item.sellerKey)!;
    const categoryId = categoryIds.get(item.category)!;
    let existing = await listings.findOne({ title: item.title, sellerId });

    if (!existing) {
      const createdAt = new Date(now - item.daysAgo * 24 * 60 * 60 * 1000);
      const res = await listings.insertOne({
        title: item.title,
        description: item.description,
        images: [item.image],
        price: item.price,
        categoryId,
        condition: item.condition,
        location: item.location,
        sellerId,
        status: item.status,
        isFeatured: item.isFeatured,
        views: item.views,
        isDeleted: false,
        createdAt,
        updatedAt: createdAt,
      });
      listingIds.set(item.title, res.insertedId);
    } else {
      listingIds.set(item.title, existing._id);
    }
  }

  const soldSeeds = [
    {
      title: "Keychron K2 Mechanical Keyboard",
      buyerKey: "buyer1",
      sellerKey: "seller1",
      txId: "BDW-DEMO-0001",
      daysAgo: 40,
      rating: 5,
      comment: "Keyboard arrived spotless and works like brand new. Super fast delivery!",
    },
    {
      title: "Minimalist Ceramic Table Lamp",
      buyerKey: "buyer2",
      sellerKey: "seller2",
      txId: "BDW-DEMO-0002",
      daysAgo: 33,
      rating: 5,
      comment: "Packed very safely and looks gorgeous on my desk. Recommended seller.",
    },
    {
      title: "Atomic Habits Hardcover Edition",
      buyerKey: "buyer3",
      sellerKey: "seller2",
      txId: "BDW-DEMO-0003",
      daysAgo: 27,
      rating: 4,
      comment: "Clean book with crisp pages. Delivery took an extra day but great value.",
    },
    {
      title: "JBL Flip 6 Bluetooth Speaker",
      buyerKey: "buyer1",
      sellerKey: "seller1",
      txId: "BDW-DEMO-0004",
      daysAgo: 19,
      rating: null,
      comment: null,
    },
  ] as const;

  for (const s of soldSeeds) {
    const existingPay = await payments.findOne({ transactionId: s.txId });
    if (existingPay) continue;

    const listingId = listingIds.get(s.title)!;
    const listingDoc = await listings.findOne({ _id: listingId });
    if (!listingDoc) continue;

    const buyerId = userIds.get(s.buyerKey)!;
    const sellerId = userIds.get(s.sellerKey)!;
    const orderDate = new Date(now - s.daysAgo * 24 * 60 * 60 * 1000);
    const shippedDate = new Date(orderDate.getTime() + 2 * 24 * 60 * 60 * 1000);
    const deliveredDate = new Date(orderDate.getTime() + 4 * 24 * 60 * 60 * 1000);

    const ordRes = await orders.insertOne({
      buyerId,
      sellerId,
      listingId: listingId.toHexString(),
      listingTitle: listingDoc.title,
      listingImage: listingDoc.images[0] ?? "",
      listingPrice: listingDoc.price,
      amount: listingDoc.price,
      status: s.rating ? "delivered" : "confirmed",
      paymentStatus: "paid",
      shippingAddress: {
        fullName: DEMO_USERS.find((u) => u.key === s.buyerKey)?.name ?? "Buyer",
        phone: DEMO_USERS.find((u) => u.key === s.buyerKey)?.phone ?? "01700000000",
        address: DEMO_USERS.find((u) => u.key === s.buyerKey)?.address ?? "Dhaka",
        city: "Dhaka",
        postalCode: "1205",
      },
      statusHistory: s.rating
        ? [
            { status: "pending", at: orderDate },
            { status: "confirmed", at: orderDate },
            { status: "shipped", at: shippedDate },
            { status: "delivered", at: deliveredDate },
          ]
        : [
            { status: "pending", at: orderDate },
            { status: "confirmed", at: orderDate },
          ],
      refundRequested: false,
      createdAt: orderDate,
      updatedAt: s.rating ? deliveredDate : orderDate,
    });

    await payments.insertOne({
      orderId: ordRes.insertedId.toHexString(),
      transactionId: s.txId,
      amount: listingDoc.price,
      method: "stripe",
      status: "paid",
      gatewayResponse: { seeded: true },
      createdAt: orderDate,
    });

    if (s.rating && s.comment) {
      await reviews.insertOne({
        orderId: ordRes.insertedId.toHexString(),
        reviewerId: buyerId,
        sellerId,
        listingId: listingId.toHexString(),
        rating: s.rating,
        comment: s.comment,
        createdAt: deliveredDate,
      });
    }
  }

  console.log("\n=== Bechedaw.com Demo Seed Complete ===");
  console.log("Role              | Email                     | Password");
  console.log("------------------|---------------------------|------------------");
  console.log(`Admin             | ${adminEmail.padEnd(25)} | (from .env ADMIN_PASSWORD)`);
  for (const u of DEMO_USERS) {
    const label =
      u.role === "seller"
        ? `Seller (${u.sellerStatus})`
        : "Buyer (user)";
    console.log(`${label.padEnd(17)} | ${u.email.padEnd(25)} | ${u.password}`);
  }
  console.log(`\nCategories: ${SEED_CATEGORIES.length}, Listings: ${DEMO_LISTINGS.length}, Demo Orders/Payments: ${soldSeeds.length}, Reviews: 3\n`);
}

seedDemo()
  .catch((err) => {
    console.error("[seed:demo] failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
