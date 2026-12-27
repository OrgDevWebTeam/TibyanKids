import mongoose from "mongoose";
import { contentMaterialSchema } from "../validation/contentMaterialValidation.js";
import { AGE_BANDS, DOMAINS, LANGUAGES } from "../../../shared/constants.js";
import {
  alwaysNeedsReview,
  CONTENT_STATUSES,
  REVIEW_NOTES_MAX,
  REVIEW_NOTE_MAX_LENGTH,
} from "../services/reviewRules.js";
import { CHALLENGE_TYPE, EDITOR_LIMITS } from "../services/editorLimits.js";
import { LEVELS, levelName } from "../services/contentLevels.js";
import { CODE_PATTERN, nextContentCode } from "../services/contentCode.js";
import {
  FAITH_SOURCES,
  MANNERS_PLACES,
  PLANET_TEXT_MAX,
  hasOutcomes,
  isPlanetStory,
} from "../services/planetLessons.js";
import { VIDEO_STATUSES, VIDEO_TYPES } from "../services/planetVideos.js";
import { LINK_KINDS, MAX_TASK_DAYS } from "../../tasks/services/familyLoopRules.js";

// One sentence in English and Arabic. A draft may leave either empty.
const bothLanguages = () => ({
  en: { type: String, trim: true, maxlength: PLANET_TEXT_MAX, default: null },
  ar: { type: String, trim: true, maxlength: PLANET_TEXT_MAX, default: null },
});

// The Faith card of a planet lesson: where it comes from, and what the child learns
const faithSchema = new mongoose.Schema(
  {
    source: { type: String, enum: [...FAITH_SOURCES, null], default: null },
    reference: { type: String, trim: true, maxlength: 200, default: null },
    learns: bothLanguages(),
  },
  { _id: false },
);

// The Manners card: a moment from the child's day and the good way to act
const mannersSchema = new mongoose.Schema(
  {
    place: { type: String, enum: [...MANNERS_PLACES, null], default: null },
    situation: bothLanguages(),
    goodManner: bothLanguages(),
  },
  { _id: false },
);

// The mission a planet lesson can end with (Add content · Mission · optional): the child gets it when
// they finish the lesson. It is part of the lesson, so it is reviewed and published with it.
const lessonMissionSchema = new mongoose.Schema(
  {
    title: bothLanguages(),
    task: bothLanguages(),
  },
  { _id: false },
);

// A planet lesson's video. It is kept apart from the material, so a lesson has a video and
// questions together. AVI and MKV are turned into MP4 first, while the status is "processing".
const videoSchema = new mongoose.Schema(
  {
    storageKey: { type: String, default: null },
    mimeType: { type: String, enum: [...VIDEO_TYPES, null], default: null },
    size: { type: Number, min: 0, default: null },
    fileName: { type: String, maxlength: 200, required: true },
    durationSeconds: { type: Number, min: 0, default: null },
    status: { type: String, enum: VIDEO_STATUSES, required: true },
    uploadedAt: { type: Date, required: true },
  },
  { _id: false },
);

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

// The question a child decides on, and its kind (the content editor). Ola's Content editor
// (119-4329) shows only the question, so the kind may be left out.
const challengeSchema = new mongoose.Schema(
  {
    type: { type: String, match: CHALLENGE_TYPE },
    question: {
      type: String,
      required: true,
      trim: true,
      maxlength: EDITOR_LIMITS.questionLength,
    },
  },
  { _id: false },
);

/** Everything but a mission and a story has a level: Ola's forms ask for none. */
function needsLevel() {
  return this.type !== "task" && this.type !== "story";
}

/** Everything but a mission, a story and a planet lesson has a time: Ola's forms ask for none. */
function needsMinutes() {
  return this.type !== "task" && this.type !== "story" && !this.faith && !this.manners;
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
        validator: (value) =>
          value === undefined || value === null || contentMaterialSchema.safeParse(value).success,
        message: "Invalid content material",
      },
    },

    ageBand: { type: String, enum: AGE_BANDS, required: true },

    // Every age band of a task or a story; `ageBand` is the first of them. Empty: only `ageBand`,
    // as everything else.
    ageBands: { type: [{ type: String, enum: AGE_BANDS }], default: undefined },

    language: {
      type: String,
      enum: LANGUAGES,
      default: "ar",
      required: true,
    },

    domain: {
      type: String,
      enum: DOMAINS,
      // A task on no planet is a family task ("Brush your teeth")
      required() {
        return this.type !== "task";
      },
    },

    // beginner, intermediate or advanced; an older number becomes its name (contentLevels.js)
    // A mission (type task) has neither: Ola's Add content form asks for no level and no time, and
    // the task picker reads a mission without a level as fitting every level.
    level: { type: String, enum: LEVELS, required: needsLevel, set: levelName },

    // Every level of a story (Building a Story); `level` is the first of them. Empty: only `level`.
    levels: { type: [{ type: String, enum: LEVELS }], default: undefined },

    estimatedMinutes: { type: Number, min: 1, required: needsMinutes },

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
    // Deactivated by a Review admin on Taxonomy: still published, but no child gets it until it is
    // activated again. Every version of the content carries it, so a new version keeps it.
    hidden: { type: Boolean, default: false },
    taskDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
    // A daily mission shows every day from taskDate; otherwise only on taskDate. With no taskDate,
    // whenever the task picker chooses it, as before.
    daily: { type: Boolean, default: false },

    // A task's days (YYYY-MM-DD). taskDate is the first of them, for what reads one day.
    taskDates: {
      type: [{ type: String, match: /^\d{4}-\d{2}-\d{2}$/ }],
      default: undefined,
      validate: {
        validator: (days) => !days || days.length <= MAX_TASK_DAYS,
        message: `At most ${MAX_TASK_DAYS} days`,
      },
    },

    // Given once, to a child who has just joined, instead of on a day
    starter: { type: Boolean, default: undefined },

    // What finishes the task: a lesson or story (every version of it), or the day's Quran or Arabic
    // lesson. Without it a parent confirms the task.
    link: {
      kind: { type: String, enum: LINK_KINDS },
      contentRoot: { type: mongoose.Schema.Types.ObjectId, ref: "Content" },
    },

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
          // The challenge question in Arabic (Content editor: "Challenge · optional")
          challengeQuestion: {
            type: String,
            trim: true,
            maxlength: EDITOR_LIMITS.questionLength,
            default: null,
          },
          // A story's outcomes in Arabic, in the same order; "" while one is not written yet
          outcomes: {
            type: [{ type: String, trim: true, maxlength: EDITOR_LIMITS.outcomeLength }],
            default: undefined,
          },
        },
        { _id: false },
      ),
      default: undefined,
    },

    // A planet lesson (src/features/content/services/planetLessons.js): its Faith or its Manners card, and its video
    faith: { type: faithSchema, default: undefined },
    manners: { type: mannersSchema, default: undefined },
    video: { type: videoSchema, default: undefined },
    mission: { type: lessonMissionSchema, default: undefined },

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

    // When it was last sent to review (In review, tibyan v2 "content admin"). Older content has none.
    submittedAt: { type: Date },

    // The last rejection. It stays while the content is fixed and reviewed again, so the reviewer
    // sees what was asked for, and goes away when the content is approved.
    rejection: { type: rejectionSchema },

    version: { type: Number, default: 1, min: 1 },

    // The readable code (CW-0124), the same for every version (src/features/content/services/contentCode.js). Content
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
    this.invalidate("material", "Manners questions require a Manners lesson");
  if (this.faith && (this.domain !== "faith" || this.type !== "lesson"))
    this.invalidate("faith", "The Faith card is for a Faith lesson");
  if (this.manners && (this.domain !== "character" || this.type !== "lesson"))
    this.invalidate("manners", "The Manners card is for a Manners lesson");
  // A draft from when a story could suggest something to the parents: its outcomes do now
  if (this.type === "story" && this.mission && !this.isModified("mission")) this.mission = null;
  if (this.mission && !this.faith && !this.manners)
    this.invalidate("mission", "Only a Faith or Manners lesson has its own task");
  // One age band and one level for what reads only one
  if (["task", "story"].includes(this.type) && this.ageBands?.length) {
    const chosen = AGE_BANDS.filter((band) => this.ageBands.includes(band));
    this.ageBands = chosen;
    this.ageBand = chosen[0];
  }
  if (this.levels?.length) {
    if (this.type !== "story") this.invalidate("levels", "Only a story has several levels");
    const chosen = LEVELS.filter((level) => this.levels.includes(level));
    this.levels = chosen;
    this.level = chosen[0];
  }
  if (this.type === "task") {
    // One day for what reads only one
    if (this.isModified("taskDates") && this.taskDates) {
      const days = [...new Set(this.taskDates)].sort();
      this.taskDates = days;
      this.taskDate = days[0] ?? null;
      this.daily = false;
    }
  }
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
    // A mission, a planet lesson and a story of the Story planet are mapped by their pillars, and any
    // other story by its outcomes: Ola's forms have no competency list
    const mapped =
      this.type === "task" ||
      Boolean(this.faith || this.manners) ||
      isPlanetStory(this) ||
      hasOutcomes(this);
    if (!mapped && (!this.competencies || this.competencies.length === 0)) {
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
