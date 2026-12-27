import { z } from "zod";
import { PLACEMENT_TRACKS } from "../services/placementItems.js";
import { oneOf, text } from "../../../shared/validationHelpers.js";

export const startPlacementSchema = z
  .object({ track: oneOf("Track", Object.keys(PLACEMENT_TRACKS)) })
  .strict();

// The answer to the open question. Every question is answered on its own: the API gives the next one
export const placementAnswerSchema = z
  .object({
    code: text("Question code").min(1).max(50),
    choice: text("Choice").regex(/^[a-z]$/, "Choice is not valid"),
  })
  .strict();

// A word or an ayah read aloud (multipart, with the sound in "audio")
export const placementReadingSchema = z
  .object({
    // Made by the app for each reading, so a repeated upload counts once
    clientAttemptId: text("clientAttemptId")
      .trim()
      .min(1, "clientAttemptId is required")
      .max(64, "clientAttemptId is too long"),
    // The reading's time ran out with nothing recorded, so no audio is sent. With audio, the app sends
    // the audio instead: what was recorded is checked.
    timedOut: z.literal("true", { error: "timedOut is not valid" }).optional(),
    // The child goes on without the microphone: the item is closed as not heard, and no audio is sent
    withoutMicrophone: z.literal("true", { error: "withoutMicrophone is not valid" }).optional(),
  })
  .strict();
