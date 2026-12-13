import { z } from "zod";
import { LANGUAGES, USER_NAME_MAX_LENGTH } from "../constants/index.js";
import { countryCode, oneOf, text, timeZoneName } from "./helpers.js";

// Deleting the family (BE-13): the parent's password, so an open session cannot delete it.
// Not trimmed: a password is compared exactly as typed.
export const deleteFamilySchema = z
  .object({
    password: z.string({ error: "Password is required" }).min(1, "Password is required"),
  })
  .strict();

const notEmpty = (body) => Object.keys(body).length > 0;

// PATCH /families/me: only the fields sent change. The email has its own route (PATCH /auth/email).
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
