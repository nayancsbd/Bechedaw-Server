import { z } from "zod";

export const aiMessageSchema = z.object({
  role: z.enum(["user", "assistant", "model"]),
  content: z
    .string()
    .trim()
    .min(1, "Message content cannot be empty")
    .max(1000, "Each message must be at most 1000 characters"),
});

export const aiChatSchema = z
  .object({
    messages: z
      .array(aiMessageSchema)
      .min(1, "At least one message is required")
      .max(10, "Conversation history is capped at 10 messages"),
  })
  .refine((data) => data.messages[data.messages.length - 1]?.role === "user", {
    message: "The last message must come from the user",
    path: ["messages"],
  });

export type AiChatInput = z.infer<typeof aiChatSchema>;
