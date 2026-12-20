import { env } from "../../config/env.js";
import { ApiError } from "../../lib/errors.js";

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

interface ImgBBResponse {
  success?: boolean;
  data?: {
    url?: string;
    display_url?: string;
  };
  error?: {
    message?: string;
  };
}

function hasValidImageMagicBytes(buffer: Buffer, mimetype: string): boolean {
  if (buffer.length < 12) return false;

  if (mimetype === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimetype === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }

  if (mimetype === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }

  return false;
}

export async function uploadImageToImgBB(
  file: Express.Multer.File,
): Promise<{ url: string }> {
  if (
    !ALLOWED_IMAGE_MIME_TYPES.includes(
      file.mimetype as (typeof ALLOWED_IMAGE_MIME_TYPES)[number],
    )
  ) {
    throw new ApiError(400, "Only JPEG, PNG, and WebP images are allowed");
  }

  if (!hasValidImageMagicBytes(file.buffer, file.mimetype)) {
    throw new ApiError(400, "File contents do not match the declared image type");
  }

  const apiKey = env.IMGBB_API_KEY;
  if (!apiKey) {
    throw new ApiError(502, "Image upload service is not configured");
  }

  const formData = new FormData();
  formData.append("image", file.buffer.toString("base64"));

  let response: Response;
  try {
    response = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        body: formData,
        signal: AbortSignal.timeout(15_000),
      },
    );
  } catch {
    throw new ApiError(502, "Failed to reach image upload service");
  }

  let payload: ImgBBResponse | null = null;
  try {
    payload = (await response.json()) as ImgBBResponse;
  } catch {
    throw new ApiError(502, "Invalid response received from image upload service");
  }

  const url = payload?.data?.url ?? payload?.data?.display_url;
  if (!response.ok || !payload?.success || !url) {
    const upstreamMsg = payload?.error?.message;
    throw new ApiError(
      502,
      upstreamMsg
        ? `Image upload failed: ${upstreamMsg}`
        : "Image upload failed at upstream host",
    );
  }

  return { url };
}
