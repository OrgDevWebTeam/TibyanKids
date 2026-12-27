import mongoose from "mongoose";
import { AGE_BANDS } from "../../../shared/constants.js";
import {
  CONTENT_STATUSES,
  REVIEW_NOTES_MAX,
  REVIEW_NOTE_MAX_LENGTH,
} from "../../content/services/reviewRules.js";
import {
  PLACEMENT_CODE,
  PLACEMENT_ITEM_TYPES,
  itemFacts,
  itemIssues,
} from "../services/placementItems.js";

// One version of an item of the placement test's bank (docs/contracts/placement-items.md): a
// question, a passage, or the reading prompt. Written and reviewed by the content team as content is
// (docs/contracts/content-review.md). What children get is a release of the published versions
// (PlacementBank.js).

/** The statuses of a version still being worked on: one per code at a time. */
export const OPEN_STATUSES = ["draft", "in_review", "approved", "rejected"];

// An approval given outside the app, recorded as it was given: by a person who has no account. It is
// never a reviewedBy (decision of 2026-12-22, docs/contracts/placement-items.md).
export const signOffSchema = new mongoose.Schema(
  {
    by: { type: String, required: true, trim: true, maxlength: 100 },
    method: { type: String, required: true, trim: true, maxlength: 100 },
    recordedBy: { type: String, required: true, trim: true, maxlength: 100 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  },
  { _id: false },
);

// Why a reviewer sent it back. Only the content team may see it.
const rejectionSchema = new mongoose.Schema(
  {
    notes: {
      type: [{ type: String, trim: true, maxlength: REVIEW_NOTE_MAX_LENGTH }],
      validate: {
        validator: (notes) => notes.length >= 1 && notes.length <= REVIEW_NOTES_MAX,
        message: `A rejection needs 1 to ${REVIEW_NOTES_MAX} notes`,
      },
    },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const placementItemSchema = new mongoose.Schema(
  {
    // The same in every version, and never given to another item, even once archived
    code: { type: String, required: true, match: PLACEMENT_CODE, immutable: true },

    type: { type: String, enum: PLACEMENT_ITEM_TYPES, required: true, immutable: true },

    // The item as placement_items.json writes it, without its code. Checked by the same zod schemas
    // (features/placement/services/placementItems.js). An ayah is only its surah and number: its text is never here.
    body: { type: mongoose.Schema.Types.Mixed, required: true },

    // Read from the body on every save, for the lists and their filters only
    track: { type: String, enum: ["arabic", "quran"] },
    kind: { type: String },
    step: { type: String },
    difficulty: { type: String },
    ageBands: { type: [{ type: String, enum: AGE_BANDS }], default: undefined },
    ayat: {
      type: [
        new mongoose.Schema(
          { surah: { type: Number, required: true }, ayah: { type: Number, required: true } },
          { _id: false },
        ),
      ],
      default: undefined,
    },

    status: { type: String, enum: CONTENT_STATUSES, default: "draft" },

    // A published version a reviewer turned off: it stays published, out of the bank children get,
    // until it is turned on again (Mousa, 2026-12-27, as Taxonomy's switch)
    inactive: { type: Boolean, default: undefined },

    // Set while the status is one of OPEN_STATUSES, for the index that allows one such version per code
    open: { type: Boolean, default: undefined },

    // Everyone who wrote this version. None of them can approve it.
    authors: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },

    submittedAt: { type: Date },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    approvalNote: { type: String, trim: true, maxlength: REVIEW_NOTE_MAX_LENGTH },
    // The last rejection. It stays while the item is fixed and reviewed again.
    rejection: { type: rejectionSchema },

    // The seeded versions: approved outside the app before the bank moved to the database
    signOff: { type: signOffSchema, default: undefined },

    publishedAt: { type: Date },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    archivedAt: { type: Date },

    version: { type: Number, default: 1, min: 1, immutable: true },
    // All versions of one item share the id of its first version
    rootId: { type: mongoose.Schema.Types.ObjectId, ref: "PlacementItem", immutable: true },
    previousVersion: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PlacementItem",
      default: null,
      immutable: true,
    },

    // The seeded versions have no author account
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", immutable: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, minimize: false },
);

placementItemSchema.pre("validate", function () {
  if (this.isNew && !this.rootId) this.rootId = this._id;
  this.open = OPEN_STATUSES.includes(this.status) ? true : undefined;

  // A version that children got, or may still have in an open test, never changes
  if (!this.isNew && ["published", "archived"].includes(this.status) && this.isModified("body")) {
    this.invalidate("body", "A published version cannot be changed: make a new version");
  }

  const issues = itemIssues(this.type, this.code, this.body);
  if (issues.length) {
    const [first] = issues;
    this.invalidate(["body", ...first.path].join("."), first.message);
    return;
  }
  Object.assign(this, itemFacts(this.type, this.body));
});

placementItemSchema.index({ rootId: 1, version: 1 }, { unique: true });
// One published version of a code
placementItemSchema.index(
  { code: 1 },
  { unique: true, partialFilterExpression: { status: "published" } },
);
// One version of a code being worked on
placementItemSchema.index(
  { code: 1, open: 1 },
  { unique: true, partialFilterExpression: { open: true } },
);
placementItemSchema.index({ status: 1, track: 1, step: 1 });

const PlacementItem = mongoose.model("PlacementItem", placementItemSchema);
export default PlacementItem;
