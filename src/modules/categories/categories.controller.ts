import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  createCategory,
  deleteCategory,
  getPublicCategoryById,
  listAllCategoriesAdmin,
  listPublicCategories,
  toggleCategoryActive,
  updateCategory,
} from "./categories.service.js";
import type {
  CategoryIdParams,
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./categories.validation.js";

export const listPublicCategoriesController = asyncHandler(async (_req, res) => {
  const data = await listPublicCategories();
  sendSuccess(res, 200, "Categories retrieved", data);
});

export const getPublicCategoryByIdController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as CategoryIdParams;
  const data = await getPublicCategoryById(id);
  sendSuccess(res, 200, "Category retrieved", data);
});

export const listAllCategoriesAdminController = asyncHandler(
  async (_req, res) => {
    const data = await listAllCategoriesAdmin();
    sendSuccess(res, 200, "All categories retrieved", data);
  },
);

export const createCategoryController = asyncHandler(async (req, res) => {
  const input = req.body as CreateCategoryInput;
  const data = await createCategory(input);
  sendSuccess(res, 201, "Category created", data);
});

export const updateCategoryController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as CategoryIdParams;
  const input = req.body as UpdateCategoryInput;
  const data = await updateCategory(id, input);
  sendSuccess(res, 200, "Category updated", data);
});

export const toggleCategoryActiveController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as CategoryIdParams;
  const data = await toggleCategoryActive(id);
  sendSuccess(
    res,
    200,
    `Category ${data.isActive ? "activated" : "deactivated"}`,
    data,
  );
});

export const deleteCategoryController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as CategoryIdParams;
  const data = await deleteCategory(id);
  sendSuccess(res, 200, "Category deleted", data);
});
