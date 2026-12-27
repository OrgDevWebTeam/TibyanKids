// The requests of the placement items' admin routes (docs/contracts/placement-items.md). What an item
// itself may hold is checked by the placement schemas (src/features/placement/services/placementItems.js), the same
// that check placement_items.json.
import { z } from "zod";
import { AGE_BANDS } from "../../../shared/constants.js";
import { CONTENT_STATUSES, REVIEW_NOTE_MAX_LENGTH } from "../../content/services/reviewRules.js";
import { PLACEMENT_CODE, PLACEMENT_ITEM_TYPES } from "../services/placementItems.js";
import { oneOf, text } from "../../../shared/validationHelpers.js";

export { rejectContentSchema as rejectPlacementItemSchema } from "../../content/validation/contentValidation.js";

const body = z.record(z.string(), z.unknown(), { error: "Body must be an object" });

// POST /placement-items: a new item, as a draft
export const createPlacementItemSchema = z
  .object({
    type: oneOf("Type", PLACEMENT_ITEM_TYPES),
    code: text("Code").regex(PLACEMENT_CODE, "Code must be 1 to 40 capital letters, digits or -"),
    body,
  })
  .strict();

// PATCH /placement-items/:id: the draft's new body. The code and the type never change.
export const updatePlacementItemSchema = z.object({ body }).strict();

// PATCH /placement-items/:id/approve
export const approvePlacementItemSchema = z
  .object({
    note: text("Note")
      .trim()
      .max(REVIEW_NOTE_MAX_LENGTH, `A note is at most ${REVIEW_NOTE_MAX_LENGTH} characters`)
      .optional(),
  })
  .strict();

// GET /placement-items
/** PUT /placement-items/order: every code in the order children get them. */
export const placementOrderSchema = z
  .object({
    codes: z
      .array(z.string().regex(PLACEMENT_CODE, "Not a placement code"))
      .min(1, "Give at least one code")
      .max(1000, "At most 1000 codes")
      .refine((codes) => new Set(codes).size === codes.length, "A code is given twice"),
  })
  .strict();

/** PATCH /placement-items/:id/active: the reviewer's switch. */
export const placementActiveSchema = z
  .object({ active: z.boolean({ error: "Say whether it is active" }) })
  .strict();

export const listPlacementItemsQuery = z
  .object({
    type: oneOf("Type", PLACEMENT_ITEM_TYPES).optional(),
    track: oneOf("Track", ["arabic", "quran"]).optional(),
    step: oneOf("Step", ["letters", "words", "reading", "quran_circle", "passage"]).optional(),
    difficulty: oneOf("Difficulty", ["easy", "hard", "spare"]).optional(),
    ageBand: oneOf("Age band", AGE_BANDS).optional(),
    status: oneOf("Status", CONTENT_STATUSES).optional(),
    q: text("Search").trim().max(40, "Search is at most 40 characters").optional(),
  })
  .strict();
