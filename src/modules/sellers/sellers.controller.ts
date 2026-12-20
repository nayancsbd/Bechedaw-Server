import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import {
  approveSellerApplicationAdmin,
  getMyLatestSellerApplication,
  getSellerDetailAdmin,
  listSellerApplicationsAdmin,
  listSellersAdmin,
  rejectSellerApplicationAdmin,
  submitSellerApplication,
  suspendSellerAdmin,
  unsuspendSellerAdmin,
} from "./sellers.service.js";
import type {
  CreateSellerApplicationInput,
  ListAdminSellersQuery,
  ListSellerApplicationsQuery,
  RejectSellerApplicationInput,
  SellerIdParams,
  SuspendSellerInput,
} from "./sellers.validation.js";

export const submitSellerApplicationController = asyncHandler(
  async (req, res) => {
    const input = req.body as CreateSellerApplicationInput;
    const data = await submitSellerApplication(req.user!, input);
    sendSuccess(res, 201, "Seller application submitted", data);
  },
);

export const getMyLatestSellerApplicationController = asyncHandler(
  async (req, res) => {
    const data = await getMyLatestSellerApplication(req.user!);
    sendSuccess(res, 200, "Seller application status retrieved", data);
  },
);

export const listSellersAdminController = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ListAdminSellersQuery;
  const data = await listSellersAdmin(query);
  sendSuccess(res, 200, "Sellers retrieved", data);
});

export const getSellerDetailAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as SellerIdParams;
  const data = await getSellerDetailAdmin(id);
  sendSuccess(res, 200, "Seller details retrieved", data);
});

export const listSellerApplicationsAdminController = asyncHandler(
  async (req, res) => {
    const query = req.query as unknown as ListSellerApplicationsQuery;
    const data = await listSellerApplicationsAdmin(query);
    sendSuccess(res, 200, "Seller applications retrieved", data);
  },
);

export const approveSellerApplicationAdminController = asyncHandler(
  async (req, res) => {
    const { id } = req.params as unknown as SellerIdParams;
    const data = await approveSellerApplicationAdmin(req.user!.id, id);
    sendSuccess(res, 200, "Seller application approved", data);
  },
);

export const rejectSellerApplicationAdminController = asyncHandler(
  async (req, res) => {
    const { id } = req.params as unknown as SellerIdParams;
    const input = (req.body ?? {}) as RejectSellerApplicationInput;
    const data = await rejectSellerApplicationAdmin(req.user!.id, id, input);
    sendSuccess(res, 200, "Seller application rejected", data);
  },
);

export const suspendSellerAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as SellerIdParams;
  const input = (req.body ?? {}) as SuspendSellerInput;
  const data = await suspendSellerAdmin(id, input);
  sendSuccess(res, 200, "Seller suspended", data);
});

export const unsuspendSellerAdminController = asyncHandler(async (req, res) => {
  const { id } = req.params as unknown as SellerIdParams;
  const data = await unsuspendSellerAdmin(id);
  sendSuccess(res, 200, "Seller unsuspended", data);
});
