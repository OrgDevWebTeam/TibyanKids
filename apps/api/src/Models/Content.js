import mongoose from "mongoose";
import { contentMaterialSchema } from "../validations/contentMaterialValidation.js";
import { AGE_BANDS, DOMAINS, LANGUAGES } from "../constants/index.js";
import {
  alwaysNeedsReview,
  CONTENT_STATUSES,
  REVIEW_NOTES_MAX,
  REVIEW_NOTE_MAX_LENGTH,
} from "../content/reviewRules.js";
import { CHALLENGE_TYPE, EDITOR_LIMITS } from "../content/editorLimits.js";
import { LEVELS, levelName } from "../content/contentLevels.js";
import { CODE_PATTERN, nextContentCode } from "../content/contentCode.js";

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

// The question a child decides on, and its kind (the content editor)
const challengeSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, match: CHALLENGE_TYPE },
    question: {
      type: String,
      required: true,
      trim: true,
      maxlength: EDITOR_LIMITS.questionLength,
    },
  },
  { _id: false },
);

/** Everything but a mission has a level and a time. */
function needsLevel() {
  return this.type !== "task";
}

const contentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },

    type: {
      type: String,
      enum: ["lesson", "story", "activity", "quran_task", "task"],
      required: true,
    },

    description: { type: String, trim: true },
    material: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
      validate: {
        validator: (value) => value === undefined || contentMaterialSchema.safeParse(value).success,
        message: "Invalid content material",
      },
    },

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

    // beginner, intermediate or advanced; an older number becomes its name (contentLevels.js)
    // A mission (type task) has neither: Ola's Add content form asks for no level and no time, and
    // the task picker reads a mission without a level as fitting every level.
    level: { type: String, enum: LEVELS, required: needsLevel, set: levelName },

    estimatedMinutes: { type: Number, min: 1, required: needsLevel },

    competencies: [{ type: mongoose.Schema.Types.ObjectId, ref: "Competency" }],

    // Everything it teaches. `domain` is the main one, and is always in the list. Content from
    // before this field has only its domain.
    pillars: {
      type: [{ type: String, enum: DOMAINS }],
      default() {
        return this.domain ? [this.domain] : [];
      },
    },

    // What the child should understand at the end, one short sentence each
    outcomes: {
      type: [{ type: String, trim: true, maxlength: EDITOR_LIMITS.outcomeLength }],
      validate: {
        validator: (outcomes) => outcomes.length <= EDITOR_LIMITS.outcomes,
        message: `At most ${EDITOR_LIMITS.outcomes} outcomes`,
      },
    },

    challenge: { type: challengeSchema, default: null },

    // The task to do at home, and its day (YYYY-MM-DD, with no time: it starts in each child's own
    // time zone). Only the content team gets them until the day is enforced.
    taskText: {
      type: String,
      trim: true,
      maxlength: EDITOR_LIMITS.taskTextLength,
      default: null,
    },
    reviewComments: {
      type: [
        {
          body: { type: String, required: true },
          by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
          at: { type: Date, default: Date.now },
        },
      ],
      default: undefined,
      select: false,
    },
    publishDate: String,
    publishedAt: Date,
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    taskDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
    // A daily mission shows every day from taskDate; otherwise only on taskDate. With no taskDate,
    // whenever the task picker chooses it, as before.
    daily: { type: Boolean, default: false },

    // The Arabic side of a piece written in both languages (Add content: "Write it in Arabic and
    // English"). title and taskText above are the English side.
    arabic: {
      type: new mongoose.Schema(
        {
          title: { type: String, trim: true, maxlength: 200, default: null },
          taskText: {
            type: String,
            trim: true,
            maxlength: EDITOR_LIMITS.taskTextLength,
            default: null,
          },
        },
        { _id: false },
      ),
      default: undefined,
    },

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

    // The readable code (CW-0124), the same for every version (src/content/contentCode.js). Content
    // from before codes gets one from scripts/backfill-content-codes.js.
    code: { type: String, match: CODE_PATTERN, immutable: true },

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
  if (this.material?.format === "faith" && (this.domain !== "faith" || this.type !== "lesson"))
    this.invalidate("material", "Faith questions require a Faith lesson");
  if (
    this.material?.format === "character" &&
    (this.domain !== "character" || this.type !== "lesson")
  )
    this.invalidate("material", "Character questions require a Character lesson");
  // A first version is the root of its own lineage
  if (this.isNew && !this.rootId) {
    this.rootId = this._id;
  }
  if (this.domain && !this.pillars.includes(this.domain)) {
    this.invalidate("pillars", "The pillars must include the main domain");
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

// New content gets the next readable code. A new version brings its first version's code.
contentSchema.pre("save", async function giveCode() {
  if (this.isNew && !this.code) this.code = await nextContentCode(this.$session());
});

contentSchema.index({
  status: 1,
  ageBand: 1,
  language: 1,
  domain: 1,
  level: 1,
});
contentSchema.index({ competencies: 1 });
contentSchema.index({ code: 1 });
// One version number per lineage. Content from before versions existed has no rootId and is skipped.
contentSchema.index(
  { rootId: 1, version: 1 },
  { unique: true, partialFilterExpression: { rootId: { $exists: true } } },
);

const Content = mongoose.model("Content", contentSchema);
export default Content;
