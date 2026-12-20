import { asyncHandler } from "../../lib/asyncHandler.js";
import { createHttpError } from "../../lib/errors.js";
import { sendSuccess } from "../../lib/response.js";
import { uploadImageToImgBB } from "./upload.service.js";

export const uploadImageController = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw createHttpError.badRequest(
      "Image file is required (multipart field name: image)",
    );
  }

  const result = await uploadImageToImgBB(req.file);
  sendSuccess(res, 201, "Image uploaded successfully", result);
});
