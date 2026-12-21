import mongoose from "mongoose";

export const RECOVERY_SOURCES = ["phone", "email", "in_person"];
// Only for a parent who lost their email. A forgotten password has its own page.
export const RECOVERY_REASONS = ["lost_email", "account_compromised"];
// Until December 2026
const OLD_REASONS = ["lost_password", "other"];
// The questions of step 1. An account is asked every one that it has an answer for.
export const RECOVERY_CHECKS = ["name", "email", "child", "children", "payment"];
const id = mongoose.Schema.Types.ObjectId;

// Platform Admin account recovery. Holds outcomes only: never the answers.
const recoveryCase = new mongoose.Schema(
  {
    reference: { type: String, unique: true, required: true, immutable: true },
    userId: { type: id, ref: "User", required: true, immutable: true },
    openedBy: { type: id, ref: "User", required: true, immutable: true },
    source: { type: String, enum: RECOVERY_SOURCES, required: true, immutable: true },
    reason: {
      type: String,
      enum: [...RECOVERY_REASONS, ...OLD_REASONS],
      required: true,
      immutable: true,
    },
    flagId: { type: id, ref: "SupportFlag", default: null },
    status: {
      type: String,
      enum: ["active", "stopped", "expired", "completed"],
      default: "active",
    },
    version: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    // A digest of the sign-in email and token version when the case was opened
    accountStamp: { type: String, required: true, select: false },
    // "phone" was a check until December 2026
    matched: {
      type: [{ type: String, enum: [...RECOVERY_CHECKS, "phone"] }],
      default: [],
    },
    // Removed when the case ends. The account then holds the confirmed address.
    newEmail: { type: String, maxlength: 254 },
    result: {
      type: new mongoose.Schema(
        {
          by: id,
          at: Date,
          auditId: id,
          reset: { type: String, enum: ["pending", "sent", "failed"] },
          flagResolved: Boolean,
        },
        { _id: false },
      ),
      default: null,
    },
    history: { type: [{ _id: false, action: String, by: id, at: Date }], default: [] },
  },
  { timestamps: true },
);
recoveryCase.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: "active" }, name: "one_active_case" },
);
recoveryCase.index({ userId: 1, createdAt: -1 });

recoveryCase.statics.nextReference = async function () {
  const counter = await this.db
    .collection("counters")
    .findOneAndUpdate(
      { _id: "accountRecovery" },
      { $inc: { value: 1 } },
      { upsert: true, returnDocument: "after", includeResultMetadata: false },
    );
  return `RC-${String(counter.value).padStart(4, "0")}`;
};

export default mongoose.model("RecoveryCase", recoveryCase);
