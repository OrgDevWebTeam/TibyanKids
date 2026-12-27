import { z } from "zod";
import { text } from "../../../shared/validationHelpers.js";

// "Mark all as read": the newest notification on the screen. It and the older ones are marked, so
// one that arrives at the same moment stays unread.
export const readAllSchema = z
  .object({
    lastNotificationId: text("Notification id").regex(
      /^[0-9a-f]{24}$/i,
      "Notification id is not valid",
    ),
  })
  .strict();
