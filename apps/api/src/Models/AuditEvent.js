import mongoose from "mongoose";

export const ALLOWED_META_KEYS = [
  "fromRole",
  "toRole",
  "reason",
  "requestId",
  "field",
  // A platform setting: its values before and after, and how the admin confirmed it
  "oldValue",
  "newValue",
  "method",
];

const auditEventSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      immutable: true,
    },

    passwordConfirmedAt: { type: Date, immutable: true },
    actorRole: { type: String, trim: true, immutable: true },

    targetType: { type: String, trim: true, immutable: true },

    targetId: { type: mongoose.Schema.Types.ObjectId, immutable: true },

    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      immutable: true,
    },

    result: {
      type: String,
      enum: ["success", "failure", "denied"],
      required: true,
      immutable: true,
    },

    meta: {
      type: mongoose.Schema.Types.Mixed,
      immutable: true,
      validate: {
        validator(value) {
          if (value == null) return true;
          return Object.entries(value).every(
            ([key, val]) =>
              ALLOWED_META_KEYS.includes(key) && typeof val === "string" && val.length <= 200,
          );
        },
        message: "meta has a key that is not allowed, or a value that is not short text",
      },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditEventSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne"],
  function () {
    throw new Error("Audit events are append-only and cannot be updated");
  },
);

auditEventSchema.pre("bulkWrite", function (ops) {
  for (const op of ops || []) {
    if (op.updateOne || op.updateMany || op.replaceOne) {
      throw new Error("Audit events are append-only and cannot be updated");
    }
  }
});

auditEventSchema.pre("bulkWrite", function (ops) {
  for (const op of ops || []) {
    if (op.deleteOne || op.deleteMany) {
      throw new Error("Audit events are append-only and cannot be deleted");
    }
  }
});

// Audit entries are never deleted by the app. Only a future retention job may delete them.
auditEventSchema.pre(["deleteOne", "deleteMany", "findOneAndDelete"], function () {
  throw new Error("Audit events are append-only and cannot be deleted");
});

// Same rule when deleting through a loaded document: saved.deleteOne()
auditEventSchema.pre("deleteOne", { document: true, query: false }, function () {
  throw new Error("Audit events are append-only and cannot be deleted");
});

auditEventSchema.pre("save", function () {
  if (!this.isNew) throw new Error("Audit events are append-only and cannot be updated");
});

auditEventSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
auditEventSchema.index({ actorId: 1, createdAt: -1 });
// The admin dashboard: the latest events of some actions
auditEventSchema.index({ action: 1, createdAt: -1 });
auditEventSchema.index({ actorRole: 1, createdAt: -1, _id: -1 });
auditEventSchema.index({ createdAt: -1, _id: -1 });

const AuditEvent = mongoose.model("AuditEvent", auditEventSchema);
export default AuditEvent;
