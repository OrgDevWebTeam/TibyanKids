import { z } from "zod";
import {
  CHILD_NAME_MAX_LENGTH,
  CHILD_PETS,
  CHILD_AVATAR_IDS,
  CHILD_NICKNAME_MAX_LENGTH,
  GENDERS,
  LANGUAGES,
} from "../../../shared/constants.js";
import { countryCode, text } from "../../../shared/validationHelpers.js";

export const petSchema = z.strictObject({ pet: z.enum(CHILD_PETS) });
/** A level number. */
const level = (label) =>
  z
    .number({
      error: (issue) =>
        issue.input === undefined ? `${label} is required` : `${label} must be a number`,
    })
    .int(`${label} must be a whole number`)
    .min(0, `${label} must be between 0 and 5`)
    .max(5, `${label} must be between 0 and 5`);

/** A list of short texts. */
const list = (label, itemMax) =>
  z
    .array(
      text(label).trim().min(1, `${label} cannot be empty`).max(itemMax, `${label} is too long`),
      { error: `${label} must be a list` },
    )
    .max(20, `${label} can have at most 20 items`);

const childFields = {
  name: text("Name")
    .trim()
    .min(1, "Name is required")
    .max(CHILD_NAME_MAX_LENGTH, `Name must be at most ${CHILD_NAME_MAX_LENGTH} characters`),
  nickname: text("Nickname")
    .trim()
    .min(1, "Nickname cannot be empty")
    .max(
      CHILD_NICKNAME_MAX_LENGTH,
      `Nickname must be at most ${CHILD_NICKNAME_MAX_LENGTH} characters`,
    ),
  dateOfBirth: z.iso.date({
    error: (issue) =>
      issue.input === undefined
        ? "Date of birth is required"
        : "Date of birth must look like 2018-03-15",
  }),
  gender: z.enum(GENDERS, {
    error: `Gender must be one of: ${GENDERS.join(", ")}`,
  }),
  avatarId: z.enum(CHILD_AVATAR_IDS).nullable(),
  country: countryCode("Country"),
  homeLanguage: z.enum(LANGUAGES, {
    error: `Home language must be one of: ${LANGUAGES.join(", ")}`,
  }),
  interests: list("Interest", 50),
  learningGoals: list("Learning goal", 100),
  arabicLevel: level("Arabic level"),
  quranLevel: level("Quran level"),
  preferredSchedule: text("Preferred schedule")
    .trim()
    .max(200, "Preferred schedule must be at most 200 characters"),
};

// Exactly 4 digits, as text so "0042" keeps its zeros. The web app's PIN pad has 4 (CHILD_PIN_LENGTH).
export const childPinSchema = z
  .object({
    pin: z.string({ error: "PIN is required" }).regex(/^[0-9]{4}$/, "The PIN must be 4 digits"),
  })
  .strict();

// Deleting a child (BE-13): the parent types the child's name, so a slip of the finger deletes nothing
export const deleteChildSchema = z
  .object({
    confirmName: z
      .string({ error: "Type the child's name to confirm" })
      .trim()
      .min(1, "Type the child's name to confirm"),
  })
  .strict();

export const createChildSchema = z
  .object(childFields)
  .partial()
  .extend({
    name: childFields.name,
    dateOfBirth: childFields.dateOfBirth,
    // Every child has a PIN from the start: the parent sets it on Add child (2026-12-30)
    pin: childPinSchema.shape.pin,
  })
  .strict();

export const updateChildSchema = z
  .object(childFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update",
  });
