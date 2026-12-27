import { z } from "zod";
import { ARABIC_STAGES } from "../services/arabicItems.js";
import { oneOf, text } from "../../../shared/validationHelpers.js";

const clientAttemptId = text("clientAttemptId")
  .trim()
  .min(1, "clientAttemptId is required")
  .max(64, "clientAttemptId is too long");

// ?stage=letters|words|meanings|sentences, text only
export const arabicItemsQuery = z.object({ stage: oneOf("Stage", ARABIC_STAGES) }).strict();

// A letter seen and heard; a word read aloud (multipart, with the audio file)
export const arabicStepSchema = z.object({ clientAttemptId }).strict();

export const arabicMeaningSchema = z
  .object({ clientAttemptId, choice: text("Choice").regex(/^[a-z]$/, "Choice is not valid") })
  .strict();

// "Which letter do you hear?": the choice is a letter's code. "Which word fills the gap?": a word's.
export const arabicQuestionSchema = z
  .object({
    clientAttemptId,
    // A choice's id (a question of the content file), or a letter's or a word's code
    choice: text("Choice").regex(/^([a-z]|[LW]-[A-Z]{1,10})$/, "Choice is not valid"),
  })
  .strict();
