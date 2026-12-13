import mongoose from "mongoose";
import {
  AGE_BANDS,
  CONTENT_STATUSES,
  DOMAINS,
  LANGUAGES,
  REVIEWED_DOMAINS,
  REVIEW_NOTES_MAX,
  REVIEW_NOTE_MAX_LENGTH,
} from "../constants/index.js";

// Quran tasks and Family Loop tasks always need a reviewer's approval before publishing
// (safety doc 2.3: tasks come from a reviewed table; ADR-0008), and so does everything about the
// Quran or faith. The author cannot switch it off.
export const alwaysNeedsReview = ({ type, domain }) =>
  type === "quran_task" || type === "task" || REVIEWED_DOMAINS.includes(domain);

// Why a reviewer sent the content back. Only the content team may see it.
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

const contentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },

    type: {
      type: String,
      enum: ["lesson", "story", "activity", "quran_task", "task"],
      required: true,
    },

    description: { type: String, trim: true },

    ageBand: { type: String, enum: AGE_BANDS, required: true },

    language: {
      type: String,
      enum: LANGUAGES,
      default: "ar",
      required: true,
    },

    domain: {
      type: String,
      enum: DOMAINS,
      required: true,
    },

    level: { type: Number, min: 1, max: 5, required: true },

    estimatedMinutes: { type: Number, min: 1, required: true },

    competencies: [{ type: mongoose.Schema.Types.ObjectId, ref: "Competency" }],

    status: {
      type: String,
      enum: CONTENT_STATUSES,
      default: "draft",
    },

    reviewRequired: { type: Boolean, default: false },

    // The reviewer chosen for it. Any other reviewer can still decide, so content never waits for
    // someone who is away. reviewedBy is who really approved it.
    assignedReviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    approvedAt: { type: Date },

    // The last rejection. It stays while the content is fixed and reviewed again, so the reviewer
    // sees what was asked for, and goes away when the content is approved.
    rejection: { type: rejectionSchema },

    version: { type: Number, default: 1, min: 1 },

    // All versions of one piece of content share the id of its first version (FR-CMS-001).
    // Content created before versions existed has no rootId: its own _id is the root.
    rootId: { type: mongoose.Schema.Types.ObjectId, ref: "Content", immutable: true },

    // The published version this one was made from (null for a first version)
    previousVersion: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Content",
      default: null,
      immutable: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Who last edited it. Only the content team may see it. Content from before this field has none.
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

contentSchema.pre("validate", function () {
  // A first version is the root of its own lineage
  if (this.isNew && !this.rootId) {
    this.rootId = this._id;
  }
  if (alwaysNeedsReview(this)) {
    this.reviewRequired = true;
  }
  if (this.status === "published") {
    if (!this.competencies || this.competencies.length === 0) {
      this.invalidate("competencies", "Published content must map to at least one competency");
    }
    if (this.reviewRequired && (!this.reviewedBy || !this.approvedAt)) {
      this.invalidate(
        "reviewedBy",
        "Review-required content needs an approved reviewer before publishing",
      );
    }
    if (this.reviewedBy && this.createdBy && this.reviewedBy.equals(this.createdBy)) {
      this.invalidate("reviewedBy", "A reviewer cannot approve content they created");
    }
  }
});

contentSchema.index({
  status: 1,
  ageBand: 1,
  language: 1,
  domain: 1,
  level: 1,
});
contentSchema.index({ competencies: 1 });
// One version number per lineage. Content from before versions existed has no rootId and is skipped.
contentSchema.index(
  { rootId: 1, version: 1 },
  { unique: true, partialFilterExpression: { rootId: { $exists: true } } },
);

const Content = mongoose.model("Content", contentSchema);
export default Content;
