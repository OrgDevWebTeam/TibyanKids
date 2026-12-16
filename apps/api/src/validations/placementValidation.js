import { z } from "zod";
import { PLACEMENT_TRACKS } from "../placement/placementItems.js";
import { oneOf, text } from "./helpers.js";

export const startPlacementSchema = z
  .object({
    track: oneOf("Track", Object.keys(PLACEMENT_TRACKS)),
    answer: z
      .strictObject({
        assessmentId: z.string().regex(/^[a-f0-9]{24}$/),
        code: z.string().min(1).max(50),
        choice: z.string().min(1).max(5),
      })
      .optional(),
  })
  .strict();

export const placementAnswersSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            code: text("Question code").min(1).max(50),
            choice: text("Choice").min(1).max(5),
          })
          .strict(),
        { error: "Answers must be a list" },
      )
      .min(1, "Answer at least one question")
      .max(100, "Too many answers"),
  })
  .strict();
