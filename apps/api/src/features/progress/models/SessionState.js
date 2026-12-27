import mongoose from "mongoose";

const expiry = { type: Date, required: true, expires: 0 };

// When an admin's login was last used (src/shared/security/adminActivity.js). _id is a digest of the token.
// It is deleted when the token itself can no longer work.
export const AdminSession = mongoose.model(
  "AdminSession",
  new mongoose.Schema({
    _id: String,
    lastSeenAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    expiresAt: expiry,
  }),
);

// A teacher gave a reason to open one child's progress (src/features/teaching/services/progressAccess.js). _id is a
// digest of the login and the child. The reason itself is in the audit log only.
export const ProgressAccess = mongoose.model(
  "ProgressAccess",
  new mongoose.Schema({ _id: String, expiresAt: expiry }),
);
