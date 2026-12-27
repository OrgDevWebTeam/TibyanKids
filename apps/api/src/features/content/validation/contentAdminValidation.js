import { z } from "zod";
import { LANGUAGES, USER_NAME_MAX_LENGTH } from "../../../shared/constants.js";
import { oneOf, text } from "../../../shared/validationHelpers.js";

// The content admin's Admin profile (tibyan v2, "content admin" 434-168251;
// docs/contracts/content-admin-profile.md). The email has its own routes, as the parent's.

/** Whether anything was sent. */
const notEmpty = (body) => Object.keys(body).length > 0;
/** A switch that may be left out. */
const onOff = (label) => z.boolean({ error: `${label} must be true or false` }).optional();

// PATCH /content-admin/me: only the fields sent change
export const contentAdminAccountSchema = z
  .object({
    name: text("Name")
      .trim()
      .min(1, "Name is required")
      .max(USER_NAME_MAX_LENGTH, `Name must be at most ${USER_NAME_MAX_LENGTH} characters`)
      .optional(),
    locale: oneOf("Language", LANGUAGES).optional(),
  })
  .strict()
  .refine(notEmpty, "Send at least one field");

// PATCH /content-admin/me/notifications: only the switches sent change
export const contentAdminNotificationsSchema = z
  .object({
    reviewDecisions: onOff("Review decisions"),
    contentReports: onOff("Reports on my content"),
    productNews: onOff("Product news"),
  })
  .strict()
  .refine(notEmpty, "Send at least one switch");
