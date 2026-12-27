import { z } from "zod";
import { ROLES } from "../../../shared/constants.js";
import { email, userName } from "../../accounts/validation/authValidation.js";
import { EXPORT_REASONS } from "./adminValidation.js";
import { objectId, oneOf, text } from "../../../shared/validationHelpers.js";

// Staff directory roles. Grants of platform_admin are denied and audited. Parents sign up themselves, with their family and the policies, and a
// child has no account.
export const STAFF_ROLES = Object.freeze([
  "teacher",
  "content_admin",
  "reviewer",
  "platform_admin",
]);

// Everyone with an account the platform admin manages: the customers (parents) and the staff
export const ACCOUNT_ROLES = Object.freeze(["parent", ...STAFF_ROLES]);
const ACCOUNT_STATES = Object.freeze(["active", "pending", "suspended", "deactivated"]);

// Why an account is suspended or deactivated. A fixed list and no free text: the reason goes to the audit log, which
// is never changed or deleted and holds no personal data.
export const SUSPEND_REASONS = Object.freeze([
  "shared_login",
  "security",
  "broke_rules",
  "left_the_team",
  "asked_by_owner",
  "other",
]);

/** A page number or size from the address. */
const page = (label, max) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .int()
    .min(1)
    .max(max);

// The Users page: search, filters and pagination. Unknown parameters are refused.
const usersQuery = z
  .object({
    search: text("Search")
      .trim()
      .min(2, "Search needs at least 2 characters")
      .max(100, "Search must be at most 100 characters")
      .optional(),
    role: oneOf("Role", ROLES).optional(),
    status: oneOf("Status", ACCOUNT_STATES).optional(),
    page: page("Page", 100000).default(1),
    limit: page("Limit", 100).default(20),
  })
  .strict();

const flag = z.enum(["open", "in_progress", "none"]).optional();
export const listUsersQuery = z.union([
  usersQuery,
  usersQuery.extend({
    scope: z.literal("staff"),
    flag,
    role: oneOf("Role", STAFF_ROLES).optional(),
  }),
  // Parents only, so there is no role to choose
  usersQuery
    .omit({ role: true })
    .extend({ scope: z.literal("customers"), flag })
    .strict(),
]);

// The admin's own password, asked again for each change
const password = text("Password").min(1, "Password is required").max(72, "Password is too long");

// Deactivating takes the same fields
export const suspendSchema = z
  .object({ reason: oneOf("Reason", SUSPEND_REASONS), password })
  .strict();

// For good, so the admin also types the account's email
export const deleteUserSchema = z
  .object({ reason: oneOf("Reason", SUSPEND_REASONS), email, password })
  .strict();

export const checkEmailSchema = z.object({ email }).strict();

export const reactivateSchema = z.object({ password }).strict();

// What a downloaded file is about: who the accounts are, or what was done by and to them
const EXPORT_CONTENTS = Object.freeze(["details", "activity"]);
const MAX_EXPORT_ACCOUNTS = 100;

export const exportUsersSchema = z
  .object({
    ids: z
      .array(objectId("Account id"), { error: "Choose the accounts to export" })
      .min(1, "Choose at least one account")
      .max(MAX_EXPORT_ACCOUNTS, `Export at most ${MAX_EXPORT_ACCOUNTS} accounts at a time`),
    content: oneOf("Content", EXPORT_CONTENTS),
    reason: oneOf("Reason", EXPORT_REASONS),
    password,
  })
  .strict();

export const createUserSchema = z
  .object({ name: userName, email, role: oneOf("Role", STAFF_ROLES), password })
  .strict();

export const changeRoleSchema = z
  .object({
    fromRole: oneOf("Current role", STAFF_ROLES).optional(),
    role: oneOf("Role", STAFF_ROLES),
    password,
  })
  .strict();
