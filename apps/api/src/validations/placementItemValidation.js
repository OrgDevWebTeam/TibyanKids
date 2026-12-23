// The requests of the placement items' admin routes (docs/contracts/placement-items.md). What an item
// itself may hold is checked by the placement schemas (src/placement/placementItems.js), the same
// that check placement_items.json.
import { z } from "zod";
import { AGE_BANDS } from "../constants/index.js";
import { CONTENT_STATUSES, REVIEW_NOTE_MAX_LENGTH } from "../content/reviewRules.js";
import { PLACEMENT_CODE, PLACEMENT_ITEM_TYPES } from "../placement/placementItems.js";
import { oneOf, text } from "./helpers.js";

export { rejectContentSchema as rejectPlacementItemSchema } from "./contentValidation.js";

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
