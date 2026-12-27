import mongoose from "mongoose";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";

/** A required link to another record, which cannot change. */
const ref = (model) => ({
  type: mongoose.Schema.Types.ObjectId,
  ref: model,
  required: true,
  immutable: true,
});
const schema = new mongoose.Schema(
  {
    familyId: ref("Family"),
    childId: ref("Child"),
    contentId: ref("Content"),
    clientAttemptId: { type: String, required: true, immutable: true },
    code: { type: String, required: true, immutable: true },
    choice: { type: String, required: true, immutable: true },
    correct: { type: Boolean, required: true, immutable: true },
    // Which planet's lesson: the Character planet uses the same questions (older rows are Faith).
    planet: { type: String, enum: ["faith", "character"], default: "faith", immutable: true },
  },
  { timestamps: true },
);
schema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});
schema.index({ childId: 1, clientAttemptId: 1 }, { unique: true });
schema.index({ childId: 1, contentId: 1, correct: 1 });
export default mongoose.model("FaithAttempt", schema);
