import { z } from "zod";
import { ROLES } from "../constants/index.js";
import { oneOf, text } from "./helpers.js";

export const ACCOUNT_STATES = Object.freeze(["active", "pending", "suspended"]);

// Why an account is suspended. A fixed list and no free text: the reason goes to the audit log, which
// is never changed or deleted and holds no personal data.
export const SUSPEND_REASONS = Object.freeze([
  "shared_login",
  "security",
  "broke_rules",
  "left_the_team",
  "asked_by_owner",
  "other",
]);

const page = (label, max) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .int()
    .min(1)
    .max(max);

// The Users page: search, filters and pagination. Unknown parameters are refused.
export const listUsersQuery = z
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

// The admin's own password, asked again for each change
const password = text("Password").min(1, "Password is required").max(72, "Password is too long");

export const suspendSchema = z
  .object({ reason: oneOf("Reason", SUSPEND_REASONS), password })
  .strict();

export const reactivateSchema = z.object({ password }).strict();
