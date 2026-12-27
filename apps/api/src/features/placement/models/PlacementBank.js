import mongoose from "mongoose";
import { signOffSchema } from "./PlacementItem.js";

// One release of the placement bank. It never changes, so editing an item never touches a test in progress.
const placementBankSchema = new mongoose.Schema(
  {
    // 1 is the seed (placement_items.json). Unique, so two publishes at once cannot both make the next one.
    number: { type: Number, required: true, min: 1, immutable: true },

    items: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "PlacementItem" }],
      required: true,
      immutable: true,
    },

    reason: {
      type: String,
      enum: ["seed", "publish", "archive", "order", "activate", "deactivate"],
      required: true,
      immutable: true,
    },

    // Who published or archived. The seed has no account behind it.
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", immutable: true },

    // The seed: the file's version, and the approval given outside the app
    seedVersion: { type: String, immutable: true },
    signOff: { type: signOffSchema, default: undefined, immutable: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

placementBankSchema.index({ number: 1 }, { unique: true });

// Append-only: a release is what open tests were drawn from
placementBankSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne"],
  function () {
    throw new Error("Placement bank releases cannot be changed");
  },
);

const PlacementBank = mongoose.model("PlacementBank", placementBankSchema);
export default PlacementBank;
