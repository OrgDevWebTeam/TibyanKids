import mongoose from "mongoose";

const expiry = { type: Date, required: true, expires: 0 };

// When an admin's login was last used. _id is a digest of the token, and it goes when the token ends.
export const AdminSession = mongoose.model(
  "AdminSession",
  new mongoose.Schema({
    _id: String,
    lastSeenAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    expiresAt: expiry,
  }),
);

// A teacher gave a reason to open one child's progress. The reason itself is in the audit log only.
export const ProgressAccess = mongoose.model(
  "ProgressAccess",
  new mongoose.Schema({ _id: String, expiresAt: expiry }),
);
