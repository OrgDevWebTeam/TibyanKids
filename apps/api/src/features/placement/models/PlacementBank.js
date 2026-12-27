import mongoose from "mongoose";
import { signOffSchema } from "./PlacementItem.js";

// One release of the placement test's published bank (docs/contracts/placement-items.md): the
// versions of the items, passages and reading prompt children were given from then on. A release
// never changes: a test is pinned to the release it started with (Assessment.placementBank), so
// editing or archiving an item never touches a test in progress. Each publish or archive makes the
// next one.
const placementBankSchema = new mongoose.Schema(
  {
    // 1 is the seed (packages/contracts/data/placement_items.json). Unique, so two publishes at the
    // same moment cannot both make the next release.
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
