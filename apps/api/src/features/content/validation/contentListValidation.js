import { z } from "zod";
import { AGE_BANDS, DOMAINS, LANGUAGES } from "../../../shared/constants.js";
import { CONTENT_STATUSES } from "../services/reviewRules.js";
import { objectId, oneOf } from "../../../shared/validationHelpers.js";
import { LEVELS } from "../services/contentLevels.js";
import { TYPES } from "./contentValidation.js";

// GET /content/:id/history
export const contentHistoryQuery = z.object({ before: objectId("before").optional() }).strict();

/** "Last edited": today, this week or this month, counted back from now. */
const EDITED_WITHIN_DAYS = [1, 7, 30];

export const listContentQuery = z.object({
  // A parent asks for what suits one of their children (API-006)
  childId: objectId("childId").optional(),
  type: oneOf("Type", TYPES).optional(),
  ageBand: oneOf("Age band", AGE_BANDS).optional(),
  language: oneOf("Language", LANGUAGES).optional(),
  domain: oneOf("Domain", DOMAINS).optional(),
  // Planets Content (tibyan v2, "content admin"): Faith and Manners together, "faith,character"
  domains: z
    .string()
    .transform((value) => [...new Set(value.split(","))])
    .pipe(z.array(oneOf("Domain", DOMAINS)).min(1).max(DOMAINS.length))
    .optional(),
  status: oneOf("Status", CONTENT_STATUSES).optional(),
  // The Content page: what is published, waiting or sent back, together ("published,in_review")
  statuses: z
    .string()
    .transform((value) => [...new Set(value.split(","))])
    .pipe(z.array(oneOf("Status", CONTENT_STATUSES)).min(1).max(CONTENT_STATUSES.length))
    .optional(),
  // Tasks and family tasks apart: "true" is only the tasks on no planet, "false" only the others
  family: z.enum(["true", "false"], { error: "Family must be true or false" }).optional(),
  // Drafts (tibyan v2, "content admin" · 13 · Drafts): only what the signed-in person made
  mine: z.enum(["true"], { error: "Mine can only be true" }).optional(),
  // The content team's list (tibyan v2, "content admin" · Content): a title or a code, the level,
  // a competency (one of the pillars), edited in the last days, and the newest edit first.
  search: z.string().trim().min(1).max(100, "Search can be at most 100 characters").optional(),
  level: oneOf("Level", LEVELS).optional(),
  pillar: oneOf("Competency", DOMAINS).optional(),
  editedWithinDays: z.coerce
    .number({ error: "Days must be a number" })
    .int()
    .refine((days) => EDITED_WITHIN_DAYS.includes(days), "Days must be 1, 7 or 30")
    .optional(),
  sort: oneOf("Sort", ["created", "edited"]).default("created"),
  page: z.coerce.number({ error: "Page must be a number" }).int().min(1).default(1),
  limit: z.coerce
    .number({ error: "Limit must be a number" })
    .int()
    .min(1)
    .max(100, "Limit can be at most 100")
    .default(20),
});

// In review (tibyan v2, "content admin" · In review, 434-166809): what the signed-in person sent
// to review. A tab (All, In review, Approved, Rejected), the type, a title or code, and sent in the
// last days. docs/contracts/content-in-review.md
const SENT_TABS = ["all", "in_review", "approved", "rejected"];

export const sentContentQuery = z.object({
  tab: oneOf("Tab", SENT_TABS).default("all"),
  type: oneOf("Type", TYPES).optional(),
  // Tasks and family tasks apart: "true" is only the tasks on no planet, "false" only the others
  family: z.enum(["true", "false"], { error: "Family must be true or false" }).optional(),
  domain: oneOf("Domain", DOMAINS).optional(),
  search: z.string().trim().min(1).max(100, "Search can be at most 100 characters").optional(),
  submittedWithinDays: z.coerce
    .number({ error: "Days must be a number" })
    .int()
    .refine((days) => EDITED_WITHIN_DAYS.includes(days), "Days must be 1, 7 or 30")
    .optional(),
  page: z.coerce.number({ error: "Page must be a number" }).int().min(1).default(1),
  limit: z.coerce
    .number({ error: "Limit must be a number" })
    .int()
    .min(1)
    .max(100, "Limit can be at most 100")
    .default(20),
});

// GET /content/:id. A parent can say which child it is for, and then only gets content that
// suits the child (API-006).
export const contentChildQuery = z.object({ childId: objectId("childId").optional() });
