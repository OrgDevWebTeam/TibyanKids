import mongoose from "mongoose";

export const RECOVERY_SOURCES = ["phone", "email", "in_person"];
export const RECOVERY_REASONS = ["lost_email", "lost_password", "account_compromised", "other"];
const id = mongoose.Schema.Types.ObjectId;

// One code sent to one destination. Only its keyed hash is kept.
const proof = () => ({
  hash: { type: String, select: false },
  expiresAt: Date,
  verifiedAt: Date,
  // The last 24 hours of codes and wrong codes. A new case for the same account starts with them.
  sentAt: { type: [Date], default: [] },
  failedAt: { type: [Date], default: [] },
});

// Platform Admin account recovery. Holds outcomes only: never the answers, a code or a phone number.
const recoveryCase = new mongoose.Schema(
  {
    reference: { type: String, unique: true, required: true, immutable: true },
    userId: { type: id, ref: "User", required: true, immutable: true },
    openedBy: { type: id, ref: "User", required: true, immutable: true },
    source: { type: String, enum: RECOVERY_SOURCES, required: true, immutable: true },
    reason: { type: String, enum: RECOVERY_REASONS, required: true, immutable: true },
    flagId: { type: id, ref: "SupportFlag", default: null },
    status: {
      type: String,
      enum: ["active", "verification_failed", "stopped", "expired", "completed"],
      default: "active",
    },
    version: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    pausedUntil: { type: Date, default: null },
    // A digest of the sign-in email and token version when the case was opened
    accountStamp: { type: String, required: true, select: false },
    matched: { type: [{ type: String, enum: ["name", "child", "phone"] }], default: [] },
    wrongAnswersAt: { type: [Date], default: [] },
    sms: proof(),
    // Removed when the case ends. The account then holds the confirmed address.
    newEmail: { type: String, maxlength: 254 },
    email: proof(),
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
