import { z } from "zod";
import { LANGUAGES, USER_NAME_MAX_LENGTH } from "../../../shared/constants.js";
import { googleLoginSchema } from "./googleValidation.js";
import { email } from "./authValidation.js";
import { countryCode, oneOf, text, timeZoneName } from "../../../shared/validationHelpers.js";

// Deleting the family (BE-13): the parent's password, so an open session cannot delete it.
// Not trimmed: a password is compared exactly as typed.
const deleteWithPassword = z
  .object({
    password: z.string({ error: "Password is required" }).min(1, "Password is required"),
  })
  .strict();

// Or, for a parent who signs in with Google, a new token from Google's button (confirmGoogle.js)
const deleteWithGoogle = googleLoginSchema;

/** Either of the two, never both. */
export const deleteFamilySchema = {
  safeParse: (body) =>
    (body?.credential === undefined ? deleteWithPassword : deleteWithGoogle).safeParse(body),
};

// POST /families/me/email: the new address, and the same proof as for deleting the family
export const emailWithPassword = deleteWithPassword.extend({ email });
const emailWithGoogle = googleLoginSchema.extend({ email });

export const emailChangeSchema = {
  safeParse: (body) =>
    (body?.credential === undefined ? emailWithPassword : emailWithGoogle).safeParse(body),
};

// POST /families/me/email/confirm
export const emailChangeCodeSchema = z
  .object({ code: text("Code").regex(/^\d{6}$/, "The code must be 6 digits") })
  .strict();

/** Whether anything was sent. */
const notEmpty = (body) => Object.keys(body).length > 0;

// PATCH /families/me: only the fields sent change. The email has its own routes (below).
export const familyAccountSchema = z
  .object({
    name: text("Name")
      .trim()
      .min(1, "Name is required")
      .max(USER_NAME_MAX_LENGTH, `Name must be at most ${USER_NAME_MAX_LENGTH} characters`)
      .optional(),
    country: countryCode("Country").optional(),
    locale: oneOf("Language", LANGUAGES).optional(),
    timeZone: timeZoneName("Time zone").optional(),
  })
  .strict()
  .refine(notEmpty, "Send at least one field");

/** A switch that may be left out. */
const onOff = (label) => z.boolean({ error: `${label} must be true or false` }).optional();

// PATCH /families/me/notifications: only the switches sent change
export const familyNotificationsSchema = z
  .object({
    dailyReminder: onOff("Daily reminder"),
    weeklyReport: onOff("Weekly report"),
    teacherNotes: onOff("Teacher notes"),
    productNews: onOff("Product news"),
  })
  .strict()
  .refine(notEmpty, "Send at least one switch");
