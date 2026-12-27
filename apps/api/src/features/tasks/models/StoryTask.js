// A story turned into a learning task package (FR-STORY-001, CRS section 8: StoryTask).
// It links one story (a Content of type "story") to one family task (a Content of type "task")
// and holds what the package adds to them: the learning outcomes, the vocabulary and the decision
// challenge. The rules for when a package may be published are in features/tasks/services/contentLinking.js.
import mongoose from "mongoose";
import Content from "../../content/models/Content.js";
import { LINK_RULES } from "../services/contentLinking.js";

export const STORY_TASK_STATUSES = ["draft", "published", "archived"];

// What each learning outcome counts toward (Ola's Building a Story, step 4 · Outcomes: Arabic, Quran,
// Faith or Manners). These are the planets' pillar names, so "character" is Manners.
export const OUTCOME_COMPETENCIES = ["arabic", "quran", "faith", "character"];

// How big each part may be. These are field sizes, not product rules.
export const STORY_TASK_LIMITS = Object.freeze({
  outcomes: 10,
  outcomeLength: 200,
  vocabulary: 30,
  wordLength: 60,
  meaningLength: 200,
  promptLength: 300,
  options: 4,
  optionLength: 120,
  // Ola's step 2 offers "up to 3 choices"; the API keeps room for the four it always took
});

const maxItems = (max, label) => ({
  validator: (items) => items.length <= max,
  message: `At most ${max} ${label}`,
});

const vocabularySchema = new mongoose.Schema(
  {
    word: { type: String, required: true, trim: true, maxlength: STORY_TASK_LIMITS.wordLength },
    meaning: {
      type: String,
      required: true,
      trim: true,
      maxlength: STORY_TASK_LIMITS.meaningLength,
    },
  },
  { _id: false },
);

const optionSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: STORY_TASK_LIMITS.optionLength,
    },
    // The same choice in Arabic (step 2). Older packages have none.
    arabicText: { type: String, trim: true, maxlength: STORY_TASK_LIMITS.optionLength },
  },
  { _id: false },
);

const storyTaskSchema = new mongoose.Schema(
  {
    // The story. It cannot be changed: a package belongs to one story.
    storyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Content",
      required: true,
      immutable: true,
    },

    // The task the child gets after the story, or null: a story may come without one. It can change
    // while the package is a draft.
    taskId: { type: mongoose.Schema.Types.ObjectId, ref: "Content", default: null },

    // Ola's optional "Second mission" (Add content · Story, step 3): a mission of the same story that
    // shows on the planet and day it has, like any dated mission. It is not given out with the story.
    secondTaskId: { type: mongoose.Schema.Types.ObjectId, ref: "Content", default: null },

    // What the parents should know about the story, one short sentence each. They read it under the
    // story's task, so a story with no task needs none.
    outcomes: {
      type: [{ type: String, trim: true, maxlength: STORY_TASK_LIMITS.outcomeLength }],
      validate: maxItems(STORY_TASK_LIMITS.outcomes, "learning outcomes"),
    },

    // The competencies of each outcome, one or several, in the same order (step 4). An empty list
    // while none is chosen yet. Older packages have one name for each outcome, or an empty list.
    outcomeCompetencies: {
      type: [[{ type: String, enum: OUTCOME_COMPETENCIES }]],
      validate: maxItems(STORY_TASK_LIMITS.outcomes, "outcome competencies"),
    },

    // Words the story teaches
    vocabulary: {
      type: [vocabularySchema],
      validate: maxItems(STORY_TASK_LIMITS.vocabulary, "vocabulary words"),
    },

    // The decision challenge: a question and a few choices, in English and Arabic (step 2)
    challenge: {
      prompt: { type: String, trim: true, maxlength: STORY_TASK_LIMITS.promptLength },
      arabicPrompt: { type: String, trim: true, maxlength: STORY_TASK_LIMITS.promptLength },
      // The place of the correct choice in options, the same in both languages. Only the content
      // team sees it: a child is never sent the answer.
      answer: { type: Number, min: 0, default: null },
      options: {
        type: [optionSchema],
        validate: maxItems(STORY_TASK_LIMITS.options, "challenge options"),
      },
    },

    status: { type: String, enum: STORY_TASK_STATUSES, default: "draft" },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Filled in when the package is published
    publishedAt: { type: Date },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

// The story and the task must exist and be the right kind of content. Whether they may be linked
// (published, same age band, shared competency) is decided when the package is published.
async function assertKind(doc, path, type) {
  const found = await Content.findOne({ _id: { $eq: doc[path] } }).select("type");
  if (!found) {
    doc.invalidate(path, `The ${type} does not exist`);
  } else if (found.type !== type) {
    doc.invalidate(path, `The ${type} must be content of type ${type}`);
  }
}

storyTaskSchema.pre("validate", async function () {
  if (this.isNew && this.storyId) await assertKind(this, "storyId", "story");
  if ((this.isNew || this.isModified("taskId")) && this.taskId) {
    await assertKind(this, "taskId", "task");
  }
  if ((this.isNew || this.isModified("secondTaskId")) && this.secondTaskId) {
    await assertKind(this, "secondTaskId", "task");
    if (this.taskId && String(this.secondTaskId) === String(this.taskId)) {
      this.invalidate("secondTaskId", "The second task must be a different one");
    }
  }
});

storyTaskSchema.pre("validate", function () {
  // A safety net: a published task always has its outcomes
  if (this.status === "published") {
    const written = this.outcomes.filter((outcome) => outcome && outcome.trim());
    if (this.taskId && written.length < LINK_RULES.MIN_OUTCOMES) {
      this.invalidate("outcomes", "A published package needs at least one learning outcome");
    }
    if (!this.publishedAt) this.publishedAt = new Date();
  }

  // A challenge is a question with at least two choices
  const { prompt, options } = this.challenge;
  if (prompt && options.length < 2) {
    this.invalidate("challenge.options", "A challenge needs at least two options");
  }
  if (!prompt && options.length > 0) {
    this.invalidate("challenge.prompt", "Challenge options need a prompt");
  }
  const { answer } = this.challenge;
  if (answer !== null && answer !== undefined && answer >= options.length) {
    this.invalidate("challenge.answer", "The correct answer must be one of the choices");
  }
  // Each list of competencies belongs to one outcome, in the same order
  if (this.outcomeCompetencies.length > this.outcomes.length) {
    this.invalidate("outcomeCompetencies", "Each list of competencies belongs to one outcome");
  }
});

// One package per story
storyTaskSchema.index({ storyId: 1 }, { unique: true });
// Finding the packages that use a task
storyTaskSchema.index({ taskId: 1 });

const StoryTask = mongoose.model("StoryTask", storyTaskSchema);
export default StoryTask;
