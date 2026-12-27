// One reward of a child (CRS section 8, FR-GAM-001): the points for one finished activity. The
// level and the streak are worked out from these (src/features/progress/services/rewardRules.js), never stored.
// A fact: it is never edited. Only the deletion of the child removes it (SEC-015).
import mongoose from "mongoose";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";
import { REWARD_SOURCES } from "../services/rewardRules.js";

const rewardEventSchema = new mongoose.Schema(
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

    source: { type: String, enum: REWARD_SOURCES, required: true, immutable: true },

    // What it is for, such as "arabic_item:letters:L-BA". One reward for each key, ever.
    key: { type: String, required: true, maxlength: 120, immutable: true },

    // The points of the rules on that day, before the daily limit
    points: { type: Number, min: 0, required: true, immutable: true },

    // The family's day, YYYY-MM-DD. Saved, so a later change of time zone never moves a streak.
    day: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true, immutable: true },

    occurredAt: { type: Date, required: true, immutable: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

rewardEventSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// Append-only: an update fails loudly instead of being ignored.
rewardEventSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne"],
  function () {
    throw new Error("Reward events are append-only and cannot be updated");
  },
);

// The same thing is rewarded once, also when two requests arrive together (VAL-010)
rewardEventSchema.index({ childId: 1, key: 1 }, { unique: true });
rewardEventSchema.index({ childId: 1, day: 1 });

const RewardEvent = mongoose.model("RewardEvent", rewardEventSchema);
export default RewardEvent;
