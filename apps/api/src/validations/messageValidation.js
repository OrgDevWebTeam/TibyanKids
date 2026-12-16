import { z } from "zod";
import { MESSAGE_MAX_LENGTH } from "../Models/TeacherMessage.js";
import { text } from "./helpers.js";

// The text of a message. It may be empty when there is a voice (checked in the controller).
export const messageSchema = z
  .object({
    text: text("Message")
      .trim()
      .max(MESSAGE_MAX_LENGTH, `Message must be at most ${MESSAGE_MAX_LENGTH} characters`)
      .default(""),
  })
  .strict();

// A teacher's message may be the note about one of their past lessons: the weekly booking and
// the lesson's date, both or neither. A form (with a voice) sends them as text fields too.
export const teacherMessageSchema = messageSchema
  .extend({
    bookingId: text("Booking id")
      .regex(/^[0-9a-f]{24}$/i, "Booking id is not valid")
      .optional(),
    date: text("Date")
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
      .optional(),
  })
  .strict()
  .refine((body) => !body.bookingId === !body.date, {
    message: "Send the booking and the date of the lesson together",
    path: ["date"],
  });

// The newest message the person has seen: it and the ones before it are marked as read
export const readMessagesSchema = z
  .object({ lastMessageId: text("Message id").regex(/^[0-9a-f]{24}$/i, "Message id is not valid") })
  .strict();
