import { z } from "zod";
import { OUTCOME_COMPETENCIES, STORY_TASK_LIMITS as LIMITS } from "../models/StoryTask.js";
import { objectId, text } from "../../../shared/validationHelpers.js";

// A Content Admin builds a story task package (FR-STORY-001). Only these fields are accepted: the
// story comes from the URL, and a client can never set the status, the author or the dates.

const outcome = text("Outcome")
  .trim()
  .min(1, "An outcome cannot be empty")
  .max(LIMITS.outcomeLength, `An outcome must be at most ${LIMITS.outcomeLength} characters`);

const vocabularyEntry = z
  .object({
    word: text("Word")
      .trim()
      .min(1, "A word cannot be empty")
      .max(LIMITS.wordLength, `A word must be at most ${LIMITS.wordLength} characters`),
    meaning: text("Meaning")
      .trim()
      .min(1, "A meaning cannot be empty")
      .max(LIMITS.meaningLength, `A meaning must be at most ${LIMITS.meaningLength} characters`),
  })
  .strict();

// Arabic text a draft may leave empty: empty is kept as "not written yet"
const arabic = (label, max) =>
  text(label)
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .nullable()
    .optional()
    .transform((value) => value || undefined);

const challengeOption = z
  .object({
    text: text("Option")
      .trim()
      .min(1, "An option cannot be empty")
      .max(LIMITS.optionLength, `An option must be at most ${LIMITS.optionLength} characters`),
    arabicText: arabic("The Arabic option", LIMITS.optionLength),
  })
  .strict();

// A decision challenge: a question with two to four choices, in English and Arabic, and which
// choice is correct (Ola's step 2). The Arabic side and the answer may wait while it is a draft.
const challenge = z
  .object({
    prompt: text("Prompt")
      .trim()
      .min(1, "The prompt cannot be empty")
      .max(LIMITS.promptLength, `The prompt must be at most ${LIMITS.promptLength} characters`),
    arabicPrompt: arabic("The Arabic prompt", LIMITS.promptLength),
    options: z
      .array(challengeOption, { error: "Options must be a list" })
      .min(2, "A challenge needs at least two options")
      .max(LIMITS.options, `A challenge can have at most ${LIMITS.options} options`),
    answer: z
      .number({ error: "The answer must be the number of a choice" })
      .int("The answer must be the number of a choice")
      .min(0, "The answer must be one of the choices")
      .nullable()
      .optional(),
  })
  .strict()
  .refine((value) => value.answer == null || value.answer < value.options.length, {
    message: "The answer must be one of the choices",
    path: ["answer"],
  });

const competency = z.enum(OUTCOME_COMPETENCIES, {
  error: "Choose Arabic, Quran, Faith or Manners",
});
// Older clients send one name, or null, for each outcome
const outcomeCompetency = z
  .union([z.array(competency), competency.nullable()], {
    error: "Choose Arabic, Quran, Faith or Manners",
  })
  .transform((value) => [...new Set([value ?? []].flat())]);

// Creates the package as a draft, or replaces the content of the existing draft.
// Anything left out is emptied: the body is the whole package. Whether it may be published is
// decided later, when the admin publishes it (features/tasks/services/contentLinking.js).
export const savePackageSchema = z
  .object({
    // null for a story with no task. It must be sent: saving replaces the draft.
    taskId: objectId("Task id").nullable(),
    // Ola's optional second mission of the same story; null or left out means none
    secondTaskId: objectId("Second task id").nullable().optional(),
    outcomes: z
      .array(outcome, { error: "Outcomes must be a list" })
      .max(LIMITS.outcomes, `At most ${LIMITS.outcomes} outcomes`)
      .default([]),
    // What each outcome counts toward, in the same order (step 4): one or several, [] while not chosen
    outcomeCompetencies: z
      .array(outcomeCompetency, { error: "Outcome competencies must be a list" })
      .max(LIMITS.outcomes, `At most ${LIMITS.outcomes} outcome competencies`)
      .default([]),
    vocabulary: z
      .array(vocabularyEntry, { error: "Vocabulary must be a list" })
      .max(LIMITS.vocabulary, `At most ${LIMITS.vocabulary} vocabulary words`)
      .refine(
        (entries) => new Set(entries.map((e) => e.word.toLowerCase())).size === entries.length,
        {
          message: "Each word can appear only once",
        },
      )
      .default([]),
    challenge: challenge.optional(),
  })
  .strict()
  .refine((value) => value.outcomeCompetencies.length <= value.outcomes.length, {
    message: "Each list of competencies belongs to one outcome",
    path: ["outcomeCompetencies"],
  });

// GET /stories/:id/task. A parent says which child the task is for (the child decides the
// age band). Staff do not need it. The controller asks for it when the caller is a parent.
export const storyTaskQuery = z.object({ childId: objectId("childId").optional() }).strict();

// Completing a story takes no body. A client cannot send a score, a status or a date: anything in
// the body is refused. (No body at all is fine.)
export const completeStorySchema = z.object({}).strict().optional();
