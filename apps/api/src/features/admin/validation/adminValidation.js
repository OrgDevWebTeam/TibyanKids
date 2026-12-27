import { z } from "zod";
import Payment from "../../billing/models/Payment.js";
import { ROLES } from "../../../shared/constants.js";
import {
  AUDIT_ACTIONS,
  AUDIT_CATEGORIES,
  AUDIT_RISKS,
} from "../../../shared/security/auditCatalog.js";
import { objectId, oneOf, text } from "../../../shared/validationHelpers.js";

// Why the log is exported. A fixed list and no free text: the reason is itself written to the audit
// log, which is never changed or deleted and holds no personal data.
export const EXPORT_REASONS = Object.freeze([
  "incident",
  "security_review",
  "legal_request",
  "family_request",
  "regular_check",
  "other",
]);

export const EXPORT_FORMATS = Object.freeze(["csv", "json"]);

// Filters shared by the admin audit view and its export (FR-ADM-002)
const instant = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .pipe(z.coerce.date())
  .optional();
const filterFields = {
  eventId: objectId("Event id").optional(),
  // An event, actor or target by its whole id, or an account by letters of its name or email
  q: text("Search")
    .trim()
    .min(2, "Search needs at least 2 characters")
    .max(100, "Search must be at most 100 characters")
    .optional(),
  action: oneOf("Action", AUDIT_ACTIONS).optional(),
  // The area of the platform and the risk of the action (src/shared/security/auditCatalog.js)
  category: oneOf("Category", AUDIT_CATEGORIES).optional(),
  risk: oneOf("Risk", AUDIT_RISKS).optional(),
  result: oneOf("Result", ["success", "failure", "denied"]).optional(),
  actorId: objectId("Actor id").optional(),
  // The role the actor had when the event was written
  role: oneOf("Role", ROLES).optional(),
  targetId: objectId("Target id").optional(),
  from: instant,
  to: instant,
};

const dateOrder = [
  (q) => !q.from || !q.to || q.from <= q.to,
  { message: "From must not be after to", path: ["from"] },
];

// The audit view: filters and pagination. Unknown parameters are refused.
export const auditEventsQuery = z
  .object({
    ...filterFields,
    page: z.coerce
      .number({ error: "Page must be a number" })
      .int()
      .min(1)
      .max(2147483647)
      .default(1),
    limit: z.coerce
      .number({ error: "Limit must be a number" })
      .int()
      .min(1)
      .max(100, "Limit can be at most 100")
      .default(20),
  })
  .strict()
  .refine(...dateOrder);

// Payment snapshots use the same date and pagination rules.
export const paymentActivityQuery = z
  .object({
    page: auditEventsQuery.shape.page,
    limit: auditEventsQuery.shape.limit,
    from: filterFields.from,
    to: filterFields.to,
  })
  .extend({
    kind: z.enum(Payment.schema.path("kind").enumValues).optional(),
    state: z.enum(Payment.schema.path("status").enumValues).optional(),
    q: objectId("Payment ID").optional(),
  })
  .strict()
  .refine(...dateOrder);
export const auditExportQuery = z
  .object({
    ...filterFields,
    password: text("Password").min(1).max(72),
    format: oneOf("Format", EXPORT_FORMATS).default("csv"),
    reason: oneOf("Reason", EXPORT_REASONS),
  })
  .strict()
  .refine(...dateOrder);

// The list to pick a child from when assigning a teacher. A search is required: the whole list of
// children is never sent.
export const adminChildrenQuery = z
  .object({
    search: text("Search")
      .trim()
      .min(2, "Search needs at least 2 characters")
      .max(50, "Search must be at most 50 characters"),
    limit: z.coerce
      .number({ error: "Limit must be a number" })
      .int()
      .min(1)
      .max(50, "Limit can be at most 50")
      .default(20),
  })
  .strict();
