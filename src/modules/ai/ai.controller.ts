import { asyncHandler } from "../../lib/asyncHandler.js";
import { sendSuccess } from "../../lib/response.js";
import { chatWithAssistant } from "./ai.service.js";
import type { AiChatInput } from "./ai.validation.js";

export const aiChatController = asyncHandler(async (req, res) => {
  const input = req.body as AiChatInput;
  const userContext = req.user ? { role: req.user.role } : undefined;
  const data = await chatWithAssistant(input, userContext);
  sendSuccess(res, 200, "Assistant reply generated", data);
});
