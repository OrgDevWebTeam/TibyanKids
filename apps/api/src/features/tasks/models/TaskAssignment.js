// A home task given to a child (FR-FAM-001). Created by the system, never by a client.
import mongoose from "mongoose";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";
import { LINK_KINDS, expiryFor } from "../services/familyLoopRules.js";

const taskAssignmentSchema = new mongoose.Schema(
  {
    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Family",
      required: true,
      immutable: true,
    },

    childId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Child",
      required: true,
      immutable: true,
    },

    // The task (a Content record of type "task") that was chosen
    taskId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Content",
      required: true,
      immutable: true,
    },

    // The completed lesson or story that triggered it, when there is one
    sourceProgressId: { type: mongoose.Schema.Types.ObjectId, ref: "Progress", immutable: true },

    // Why selectTask chose it (ADR-0008), kept so a parent or reviewer can see the reason
    reasonRule: { type: String, immutable: true },

    sourceWeeklyInsightId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WeeklyInsight",
      immutable: true,
    },

    // A planned task: every version of it, and the day (YYYY-MM-DD, the family's) or "starter".
    // A story's task: "story:" and its story
    taskRoot: { type: mongoose.Schema.Types.ObjectId, ref: "Content", immutable: true },
    scheduleKey: { type: String, immutable: true },

    // The story this task came with, whatever its version. The task stays while the story is live
    // (features/tasks/services/storyTasks.js).
    storyRoot: { type: mongoose.Schema.Types.ObjectId, ref: "Content", immutable: true },

    // A suggestion for the parent (a family task): the parent marks it done on its day. The child does not see it, so it gives no meal, XP or evidence and lights no streak.
    forParent: { type: Boolean, immutable: true },

    // The content that finishes it, as it was when the task was given
    link: {
      kind: { type: String, enum: LINK_KINDS, immutable: true },
      contentRoot: { type: mongoose.Schema.Types.ObjectId, ref: "Content", immutable: true },
    },

    assignedAt: { type: Date, default: Date.now, immutable: true },

    // Set from assignedAt by the rules file. Never sent by a client.
    expiresAt: { type: Date, immutable: true },

    // When the child had done it (the parent confirmed, or its content was finished), and the pet's
    // meals of that day
    childDoneAt: Date,
    childDoneMeals: Number,
    // Set once: the parent's observation is saved, or the linked content is finished
    completedAt: { type: Date },
  },
  { timestamps: true },
);

taskAssignmentSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

taskAssignmentSchema.pre("validate", function () {
  if (this.isNew && !this.expiresAt) this.expiresAt = expiryFor(this.assignedAt);
});

taskAssignmentSchema.index({ childId: 1, childDoneAt: 1 });
taskAssignmentSchema.index({ familyId: 1, childId: 1, completedAt: 1, expiresAt: 1 });
// One lesson or story triggers a task only once for a child
taskAssignmentSchema.index(
  { childId: 1, sourceProgressId: 1 },
  { unique: true, partialFilterExpression: { sourceProgressId: { $exists: true } } },
);

taskAssignmentSchema.index(
  { childId: 1, sourceWeeklyInsightId: 1, taskId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      sourceWeeklyInsightId: { $exists: true },
    },
  },
);

// A planned task is given once for each of its days, and a starter task once
taskAssignmentSchema.index(
  { childId: 1, taskRoot: 1, scheduleKey: 1 },
  { unique: true, partialFilterExpression: { scheduleKey: { $exists: true } } },
);

const TaskAssignment = mongoose.model("TaskAssignment", taskAssignmentSchema);
export default TaskAssignment;
