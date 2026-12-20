import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  approveSellerApplicationAdminController,
  getMyLatestSellerApplicationController,
  getSellerDetailAdminController,
  listSellerApplicationsAdminController,
  listSellersAdminController,
  rejectSellerApplicationAdminController,
  submitSellerApplicationController,
  suspendSellerAdminController,
  unsuspendSellerAdminController,
} from "./sellers.controller.js";
import {
  createSellerApplicationSchema,
  listAdminSellersQuerySchema,
  listSellerApplicationsQuerySchema,
  rejectSellerApplicationSchema,
  sellerIdParamsSchema,
  suspendSellerSchema,
} from "./sellers.validation.js";

// User routes: mounted at /api/seller-applications
const applicationsRouter = Router();
applicationsRouter.use(authenticate);

applicationsRouter.post(
  "/",
  validate({ body: createSellerApplicationSchema }),
  submitSellerApplicationController,
);
applicationsRouter.get("/me", getMyLatestSellerApplicationController);

// Admin seller routes: mounted at /api/admin/sellers
const adminSellersRouter = Router();
adminSellersRouter.use(authenticate, authorize("admin"));

adminSellersRouter.get(
  "/",
  validate({ query: listAdminSellersQuerySchema }),
  listSellersAdminController,
);
adminSellersRouter.get(
  "/:id",
  validate({ params: sellerIdParamsSchema }),
  getSellerDetailAdminController,
);
adminSellersRouter.patch(
  "/:id/suspend",
  validate({ params: sellerIdParamsSchema, body: suspendSellerSchema }),
  suspendSellerAdminController,
);
adminSellersRouter.patch(
  "/:id/unsuspend",
  validate({ params: sellerIdParamsSchema }),
  unsuspendSellerAdminController,
);

// Admin seller applications routes: mounted at /api/admin/seller-applications
const adminApplicationsRouter = Router();
adminApplicationsRouter.use(authenticate, authorize("admin"));

adminApplicationsRouter.get(
  "/",
  validate({ query: listSellerApplicationsQuerySchema }),
  listSellerApplicationsAdminController,
);
adminApplicationsRouter.patch(
  "/:id/approve",
  validate({ params: sellerIdParamsSchema }),
  approveSellerApplicationAdminController,
);
adminApplicationsRouter.patch(
  "/:id/reject",
  validate({
    params: sellerIdParamsSchema,
    body: rejectSellerApplicationSchema,
  }),
  rejectSellerApplicationAdminController,
);

export const sellerApplicationsRouter = applicationsRouter;
export const adminSellersRouterExport = adminSellersRouter;
export const adminSellerApplicationsRouter = adminApplicationsRouter;
