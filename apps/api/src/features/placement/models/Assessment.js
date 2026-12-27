import mongoose from "mongoose";
import { UNCLEAR_REASONS } from "../services/placementFlow.js";
import { DOMAINS } from "../../../shared/constants.js";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";
import { recordAssessmentEvidence } from "../../progress/services/growthService.js";

const itemSchema = new mongoose.Schema(
  {
    itemCode: { type: String, required: true, trim: true, maxlength: 50 },

    response: { type: String, trim: true, maxlength: 500 },

    correct: { type: Boolean, default: null },

    audioRef: { type: String, trim: true, maxlength: 300 },

    // A placement question: its choices' ids, in the order this child sees them
    choiceOrder: { type: [String], default: undefined },

    // A placement item read aloud: the outcome and the counts only. Never the audio nor what was
    // said (docs/ai/placement-test-design.md §10)
    reads: { type: Number, min: 0 },
    decision: { type: String, enum: ["accepted", "error", "uncertain", "unreadable"] },
    wordErrors: { type: Number, min: 0 },
    haraka: { type: Boolean },
    qalqala: { type: Boolean },
    // The last recording sent, so the same upload sent twice counts once
    lastAttemptId: { type: String, maxlength: 64 },
    // Recordings that were not readings (features/placement/services/placementFlow.js): how many, how many of them
    // were times that ran out with nothing recorded, how many times the AI service failed, and the
    // last reason. Codes and counts only. A test from before these fields reads them as none.
    unclear: { type: Number, min: 0 },
    timeouts: { type: Number, min: 0 },
    aiFailures: { type: Number, min: 0 },
    lastReason: { type: String, enum: [...UNCLEAR_REASONS, null] },

    answeredAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const assessmentSchema = new mongoose.Schema(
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

    kind: {
      type: String,
      enum: ["baseline", "follow_up"],
      default: "baseline",
      immutable: true,
    },

    domain: {
      type: String,
      enum: DOMAINS,
      required: true,
      immutable: true,
    },

    status: {
      type: String,
      enum: ["in_progress", "completed", "abandoned"],
      default: "in_progress",
    },

    items: [itemSchema],

    // A placement: the release of the placement bank it was drawn from, kept to the end, so the
    // content team's changes never reach a test already open (docs/contracts/placement-items.md).
    // A placement from before the bank moved to the database has none: it was drawn from release 1.
    placementBank: { type: mongoose.Schema.Types.ObjectId, ref: "PlacementBank", immutable: true },

    // A Quran placement: a child at the first Arabic level reads the passage's first ayah only
    firstAyahOnly: { type: Boolean },

    // A Quran placement whose reading was not clear enough: the circle questions gave the level,
    // and the teacher confirms it
    provisional: { type: Boolean },

    score: { type: Number, min: 0, max: 100, default: null },

    level: { type: Number, min: 0, max: 5, default: null },

    startedAt: { type: Date, default: Date.now },

    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

assessmentSchema.pre("validate", function () {
  if (this.status === "completed") {
    if (!this.completedAt) this.completedAt = new Date();
    if (this.level == null) this.invalidate("level", "A completed assessment needs a level");
  }
  if (this.status !== "completed" && this.completedAt) {
    this.invalidate("status", "Only a completed assessment can have completedAt");
  }
});

assessmentSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// A completed assessment is evidence for the Growth Map (FR-GRW-001). Saving the assessment must
// never fail because of the Growth Map, so a failure is logged (ids only) and it stays saved.
assessmentSchema.pre("save", function () {
  this.$locals.becameCompleted =
    this.status === "completed" && (this.isNew || this.isModified("status"));
});

assessmentSchema.post("save", async function (doc) {
  if (!doc.$locals.becameCompleted) return;
  doc.$locals.becameCompleted = false;
  try {
    await recordAssessmentEvidence(doc, { session: doc.$session() });
  } catch (error) {
    console.error(`Growth evidence failed for assessment ${doc._id}: ${error.message}`);
  }
});

assessmentSchema.index(
  { childId: 1, domain: 1, kind: 1 },
  { unique: true, partialFilterExpression: { status: "in_progress" } },
);
assessmentSchema.index({ familyId: 1, childId: 1, status: 1 });

const Assessment = mongoose.model("Assessment", assessmentSchema);
export default Assessment;
