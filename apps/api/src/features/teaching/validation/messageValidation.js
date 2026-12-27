import { z } from "zod";
import { MESSAGE_MAX_LENGTH } from "../models/TeacherMessage.js";
import { text } from "../../../shared/validationHelpers.js";

// The text of a message. It may be empty when there is a voice (checked in the controller).
export const messageSchema = z
  .object({
    text: text("Message")
      .trim()
      .max(MESSAGE_MAX_LENGTH, `Message must be at most ${MESSAGE_MAX_LENGTH} characters`)
      .default(""),
  })
  .strict();

// The newest message the person has seen: it and the ones before it are marked as read
export const readMessagesSchema = z
  .object({ lastMessageId: text("Message id").regex(/^[0-9a-f]{24}$/i, "Message id is not valid") })
  .strict();
