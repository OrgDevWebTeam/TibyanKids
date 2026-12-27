// The code of an admin's second sign-in step. One for each account and purpose, kept only as a keyed hash.
import mongoose from "mongoose";

export default mongoose.model(
  "AdminCode",
  new mongoose.Schema({
    // "<purpose>:<user id>"
    _id: String,
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // A digest of what the browser holds after the right password. Only for a sign-in
    challengeHash: String,
    // The login may be finished until then, with a new code if need be
    challengeUntil: Date,
    // The password that was right belongs to this version of the account
    tokenVersion: { type: Number, default: 0 },
    email: { type: String, required: true },
    codeHash: { type: String, required: true },
    codeUntil: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    // The last times a code was sent, for the limit
    sentAt: { type: [Date], default: [] },
    expiresAt: { type: Date, required: true, expires: 0 },
  }),
);
