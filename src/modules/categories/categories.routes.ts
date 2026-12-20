import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  createCategoryController,
  deleteCategoryController,
  getPublicCategoryByIdController,
  listAllCategoriesAdminController,
  listPublicCategoriesController,
  toggleCategoryActiveController,
  updateCategoryController,
} from "./categories.controller.js";
import {
  categoryIdParamsSchema,
  createCategorySchema,
  updateCategorySchema,
} from "./categories.validation.js";

// Public routes: mounted at /api/categories
const publicRouter = Router();

publicRouter.get("/", listPublicCategoriesController);
publicRouter.get(
  "/:id",
  validate({ params: categoryIdParamsSchema }),
  getPublicCategoryByIdController,
);

// Admin routes: mounted at /api/admin/categories
const adminRouter = Router();

adminRouter.use(authenticate, authorize("admin"));

adminRouter.get("/", listAllCategoriesAdminController);
adminRouter.post(
  "/",
  validate({ body: createCategorySchema }),
  createCategoryController,
);
adminRouter.put(
  "/:id",
  validate({ params: categoryIdParamsSchema, body: updateCategorySchema }),
  updateCategoryController,
);
adminRouter.patch(
  "/:id/toggle",
  validate({ params: categoryIdParamsSchema }),
  toggleCategoryActiveController,
);
adminRouter.delete(
  "/:id",
  validate({ params: categoryIdParamsSchema }),
  deleteCategoryController,
);

export const categoriesRouter = publicRouter;
export const adminCategoriesRouter = adminRouter;
