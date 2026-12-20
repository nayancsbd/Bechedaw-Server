import { ObjectId, type WithId } from "mongodb";
import {
  getCategoriesCollection,
  getListingsCollection,
} from "../../lib/db.js";
import { createHttpError } from "../../lib/errors.js";
import { COLLECTIONS, type CategoryDocument } from "../../types/domain.js";
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./categories.validation.js";

export interface CategoryDTO {
  id: string;
  name: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: Date;
  listingCount?: number;
}

interface AggregatedCategory extends WithId<CategoryDocument> {
  listingCount?: number;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toCategoryDTO(doc: AggregatedCategory): CategoryDTO {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    description: doc.description,
    image: doc.image,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    ...(doc.listingCount !== undefined
      ? { listingCount: doc.listingCount }
      : {}),
  };
}

function buildCategoryWithCountsPipeline(match: Record<string, unknown>) {
  return [
    { $match: match },
    {
      $addFields: {
        categoryIdStr: { $toString: "$_id" },
      },
    },
    {
      $lookup: {
        from: COLLECTIONS.LISTINGS,
        let: { catId: "$categoryIdStr" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$categoryId", "$$catId"] },
              status: "approved",
              isDeleted: { $ne: true },
            },
          },
          { $count: "count" },
        ],
        as: "listingStats",
      },
    },
    {
      $addFields: {
        listingCount: {
          $ifNull: [{ $arrayElemAt: ["$listingStats.count", 0] }, 0],
        },
      },
    },
    {
      $project: {
        categoryIdStr: 0,
        listingStats: 0,
      },
    },
    { $sort: { name: 1 } },
  ];
}

export async function listPublicCategories(): Promise<CategoryDTO[]> {
  const categories = getCategoriesCollection();
  const docs = await categories
    .aggregate<AggregatedCategory>(
      buildCategoryWithCountsPipeline({ isActive: true }),
    )
    .toArray();
  return docs.map(toCategoryDTO);
}

export async function listAllCategoriesAdmin(): Promise<CategoryDTO[]> {
  const categories = getCategoriesCollection();
  const docs = await categories
    .aggregate<AggregatedCategory>(buildCategoryWithCountsPipeline({}))
    .toArray();
  return docs.map(toCategoryDTO);
}

export async function getPublicCategoryById(id: string): Promise<CategoryDTO> {
  const categories = getCategoriesCollection();
  const _id = new ObjectId(id);

  const docs = await categories
    .aggregate<AggregatedCategory>(
      buildCategoryWithCountsPipeline({ _id, isActive: true }),
    )
    .toArray();

  const doc = docs[0];
  if (!doc) {
    throw createHttpError.notFound("Category not found");
  }
  return toCategoryDTO(doc);
}

export async function createCategory(
  input: CreateCategoryInput,
): Promise<CategoryDTO> {
  const categories = getCategoriesCollection();
  const duplicate = await categories.findOne({
    name: { $regex: `^${escapeRegex(input.name)}$`, $options: "i" },
  });
  if (duplicate) {
    throw createHttpError.conflict(
      `Category "${input.name}" already exists`,
    );
  }

  const doc: CategoryDocument = {
    name: input.name,
    description: input.description,
    image: input.image,
    isActive: input.isActive ?? true,
    createdAt: new Date(),
  };

  const result = await categories.insertOne(doc);
  return {
    id: result.insertedId.toHexString(),
    ...doc,
    listingCount: 0,
  };
}

export async function updateCategory(
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryDTO> {
  const categories = getCategoriesCollection();
  const _id = new ObjectId(id);

  const existing = await categories.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Category not found");
  }

  if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
    const duplicate = await categories.findOne({
      _id: { $ne: _id },
      name: { $regex: `^${escapeRegex(input.name)}$`, $options: "i" },
    });
    if (duplicate) {
      throw createHttpError.conflict(
        `Category "${input.name}" already exists`,
      );
    }
  }

  const updates: Partial<CategoryDocument> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.description !== undefined) updates.description = input.description;
  if (input.image !== undefined) updates.image = input.image;
  if (input.isActive !== undefined) updates.isActive = input.isActive;

  await categories.updateOne({ _id }, { $set: updates });

  const docs = await categories
    .aggregate<AggregatedCategory>(buildCategoryWithCountsPipeline({ _id }))
    .toArray();
  const updated = docs[0];
  if (!updated) {
    throw createHttpError.notFound("Category not found");
  }
  return toCategoryDTO(updated);
}

export async function toggleCategoryActive(id: string): Promise<CategoryDTO> {
  const categories = getCategoriesCollection();
  const _id = new ObjectId(id);

  const existing = await categories.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Category not found");
  }

  const nextState = !existing.isActive;
  await categories.updateOne({ _id }, { $set: { isActive: nextState } });

  return toCategoryDTO({
    ...existing,
    isActive: nextState,
  });
}

export async function deleteCategory(id: string): Promise<{ deletedId: string }> {
  const categories = getCategoriesCollection();
  const listings = getListingsCollection();
  const _id = new ObjectId(id);

  const existing = await categories.findOne({ _id });
  if (!existing) {
    throw createHttpError.notFound("Category not found");
  }

  const listingCount = await listings.countDocuments({
    categoryId: id,
    isDeleted: { $ne: true },
  });

  if (listingCount > 0) {
    throw createHttpError.conflict(
      `Cannot delete category "${existing.name}" because ${listingCount} listing(s) still use it`,
    );
  }

  await categories.deleteOne({ _id });
  return { deletedId: id };
}
