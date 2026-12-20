import {
  createPartFromFunctionResponse,
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
} from "@google/genai";
import { env } from "../../config/env.js";
import { ApiError } from "../../lib/errors.js";
import { LISTING_CONDITIONS } from "../../types/domain.js";
import { listPublicCategories } from "../categories/categories.service.js";
import { listPublicListings } from "../listings/listings.service.js";
import type { AiChatInput } from "./ai.validation.js";

export interface SafeListingCard {
  id: string;
  title: string;
  price: number;
  condition: string;
  location: string;
  category: string;
  image: string;
}

const SYSTEM_INSTRUCTION = [
  "You are Bechedaw Assistant, the concise, friendly shopping and marketplace helper for Bechedaw.com, a community marketplace for pre-owned goods.",
  "You can answer FAQs about buying, selling, seller approval (apply -> admin approves -> seller submits listing -> admin approves listing), Stripe Checkout payments (server-verified), order lifecycle (pending -> confirmed -> shipped -> delivered, unpaid pending cancel, refund requests), and reviews (delivered orders only, once per order).",
  "You can explain item conditions (new, like-new, used, refurbished) and general pricing tips.",
  "When users ask for products or recommendations, ALWAYS call search_listings and recommend ONLY the listings returned by the tool.",
  "Never invent listings, prices, stock, IDs, or availability.",
  "If search_listings returns no matches, clearly say nothing matched and call get_categories to suggest available categories.",
  "Keep answers short and clear (a few sentences or concise bullets). Do not dump raw JSON or internal IDs.",
  "If a request is off-topic (unrelated to Bechedaw.com, buying/selling pre-owned goods, or marketplace help), politely decline and steer back to marketplace topics.",
].join(" ");

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_listings",
    description:
      "Search live approved listings on Bechedaw.com using optional keywords, category name, price range, condition, and location.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Search keywords matching listing title or description.",
        },
        categoryName: {
          type: Type.STRING,
          description: "Category name such as Electronics, Mobiles, Books, Furniture.",
        },
        minPrice: {
          type: Type.NUMBER,
          description: "Minimum price in BDT.",
        },
        maxPrice: {
          type: Type.NUMBER,
          description: "Maximum price in BDT.",
        },
        condition: {
          type: Type.STRING,
          enum: [...LISTING_CONDITIONS],
          description: "Listing condition filter.",
        },
        location: {
          type: Type.STRING,
          description: "City or area filter, e.g. Dhaka, Chattogram.",
        },
        limit: {
          type: Type.NUMBER,
          description: "Maximum number of results to return (1 to 8).",
        },
      },
    },
  },
  {
    name: "get_categories",
    description:
      "Retrieve active marketplace categories with their descriptions and live listing counts.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

let aiClient: GoogleGenAI | null = null;
let aiClientKey: string | null = null;

function getGenAI(): GoogleGenAI {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes("replace_me")) {
    throw new ApiError(
      502,
      "Bechedaw Assistant is temporarily unavailable. Please try again later.",
    );
  }
  if (!aiClient || aiClientKey !== apiKey) {
    aiClientKey = apiKey;
    aiClient = new GoogleGenAI({ apiKey });
  }
  return aiClient;
}

export async function executeSearchListings(
  args: Record<string, unknown>,
): Promise<SafeListingCard[]> {
  const q = typeof args.query === "string" && args.query.trim() ? args.query.trim() : undefined;
  const category =
    typeof args.categoryName === "string" && args.categoryName.trim()
      ? args.categoryName.trim()
      : undefined;
  const minPrice =
    typeof args.minPrice === "number" && Number.isFinite(args.minPrice) && args.minPrice >= 0
      ? args.minPrice
      : undefined;
  const maxPrice =
    typeof args.maxPrice === "number" && Number.isFinite(args.maxPrice) && args.maxPrice >= 0
      ? args.maxPrice
      : undefined;
  const condition =
    typeof args.condition === "string" &&
    (LISTING_CONDITIONS as readonly string[]).includes(args.condition)
      ? [args.condition]
      : undefined;
  const location =
    typeof args.location === "string" && args.location.trim()
      ? args.location.trim()
      : undefined;
  const rawLimit = typeof args.limit === "number" && Number.isFinite(args.limit) ? args.limit : 5;
  const limit = Math.min(8, Math.max(1, Math.round(rawLimit)));

  const safeMin =
    minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice
      ? maxPrice
      : minPrice;
  const safeMax =
    minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice
      ? minPrice
      : maxPrice;

  const result = await listPublicListings({
    q,
    category,
    minPrice: safeMin,
    maxPrice: safeMax,
    condition,
    location,
    sort: "newest",
    page: 1,
    limit,
  });

  return result.items.map((item) => ({
    id: item.id,
    title: item.title,
    price: item.price,
    condition: item.condition,
    location: item.location,
    category: item.categoryName,
    image: item.images[0] ?? "",
  }));
}

export async function executeGetCategories() {
  const categories = await listPublicCategories();
  return categories.map((c) => ({
    name: c.name,
    description: c.description,
    listingCount: c.listingCount ?? 0,
  }));
}

function mapGeminiError(err: unknown): ApiError {
  if (err instanceof ApiError) {
    return err;
  }

  const status =
    err && typeof err === "object" && "status" in err
      ? (err as { status?: number }).status
      : undefined;
  const message =
    err && typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message).toLowerCase()
      : "";

  if (
    status === 429 ||
    message.includes("quota") ||
    message.includes("resource_exhausted") ||
    message.includes("rate limit")
  ) {
    return new ApiError(
      429,
      "Bechedaw Assistant is currently busy. Please wait a moment and try again.",
    );
  }

  return new ApiError(
    502,
    "Bechedaw Assistant is temporarily unavailable. Please try again shortly.",
  );
}

export async function chatWithAssistant(
  input: AiChatInput,
  userContext?: { name?: string; role?: string },
): Promise<{ reply: string; listings: SafeListingCard[] }> {
  const ai = getGenAI();
  const collectedListings = new Map<string, SafeListingCard>();

  const contents: Content[] = input.messages.map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.content }],
  }));

  const contextSuffix = userContext?.role
    ? ` Current signed-in user role: ${userContext.role}.`
    : "";

  try {
    for (let round = 0; round < 3; round++) {
      const response = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents,
        config: {
          systemInstruction: `${SYSTEM_INSTRUCTION}${contextSuffix}`,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          temperature: 0.4,
          abortSignal: AbortSignal.timeout(20_000),
        },
      });

      const candidate = response.candidates?.[0];
      const finishReason = candidate?.finishReason;
      if (
        finishReason &&
        ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT"].includes(
          String(finishReason),
        )
      ) {
        return {
          reply:
            "I cannot respond to that request. Ask me about finding pre-owned items, selling, orders, payments, or reviews on Bechedaw.com.",
          listings: Array.from(collectedListings.values()),
        };
      }

      const functionCalls = response.functionCalls ?? [];
      if (functionCalls.length === 0) {
        const reply = (response.text ?? "").trim();
        if (!reply) {
          throw new ApiError(
            502,
            "Bechedaw Assistant could not generate a response. Please try again.",
          );
        }
        return {
          reply,
          listings: Array.from(collectedListings.values()),
        };
      }

      if (candidate?.content) {
        contents.push(candidate.content);
      }

      const responseParts = [];
      for (const call of functionCalls) {
        const callName = call.name ?? "";
        const callId = call.id ?? callName;
        const callArgs = (call.args ?? {}) as Record<string, unknown>;

        if (callName === "search_listings") {
          const results = await executeSearchListings(callArgs);
          for (const card of results) {
            collectedListings.set(card.id, card);
          }
          responseParts.push(
            createPartFromFunctionResponse(callId, callName, {
              listings: results,
              count: results.length,
            }),
          );
        } else if (callName === "get_categories") {
          const categories = await executeGetCategories();
          responseParts.push(
            createPartFromFunctionResponse(callId, callName, {
              categories,
              count: categories.length,
            }),
          );
        } else {
          responseParts.push(
            createPartFromFunctionResponse(callId, callName, {
              error: "Unknown tool requested",
            }),
          );
        }
      }

      contents.push({
        role: "user",
        parts: responseParts,
      });
    }

    return {
      reply:
        "I checked the marketplace for you, but could not complete the summary. Please try rephrasing your question.",
      listings: Array.from(collectedListings.values()),
    };
  } catch (err) {
    throw mapGeminiError(err);
  }
}
