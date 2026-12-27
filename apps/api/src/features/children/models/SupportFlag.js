import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

export const resolutionOutcomes = [
  "password_changed",
  "account_recovered",
  "account_verified",
  "account_suspended",
  "issue_resolved",
  "no_further_action",
  "false_alarm",
  "other",
];
export const priorities = ["low", "medium", "high"];
// Flags the platform raises itself. They have no creator.
export const AUTOMATIC = ["shared_login"];
export const statuses = ["open", "in_progress", "resolved"];
const id = mongoose.Schema.Types.ObjectId;
const flag = new mongoose.Schema(
  {
    reference: { type: String, unique: true, immutable: true, default: () => "SF-" + randomUUID() },
    // Always an account now. Flags about a child were made until December 2026 and stay readable.
    targetType: { type: String, enum: ["User", "Child"], required: true, immutable: true },
    targetId: { type: id, required: true, immutable: true },
    reason: { type: String, required: true, immutable: true, maxlength: 160 },
    description: { type: String, required: true, immutable: true, maxlength: 2000, select: false },
    priority: { type: String, enum: priorities, required: true },
    status: { type: String, enum: statuses, default: "open" },
    owner: { type: id, ref: "User", default: null },
    automatic: { type: String, enum: AUTOMATIC, immutable: true },
    creator: {
      type: id,
      ref: "User",
      required() {
        return !this.automatic;
      },
      immutable: true,
    },
    // Shared login only: the two countries and time zones, and when. Never an address.
    places: {
      type: [{ _id: false, country: String, timeZone: String, at: Date }],
      default: undefined,
      select: false,
    },
    version: { type: Number, default: 0 },
    notes: {
      type: [{ _id: false, author: id, text: String, at: Date }],
      select: false,
      default: [],
    },
    history: {
      type: [{ _id: false, actor: id, at: Date, priority: String, status: String, owner: id }],
      select: false,
      default: [],
    },
    resolution: {
      type: new mongoose.Schema(
        {
          outcome: { type: String, enum: resolutionOutcomes, required: true },
          note: { type: String, trim: true, required: true, maxlength: 2000 },
          by: id,
          at: Date,
        },
        { _id: false },
      ),
      select: false,
      default: null,
    },
  },
  { timestamps: true },
);
flag.index({ status: 1, createdAt: -1, _id: -1 });
flag.index({ targetType: 1, targetId: 1, status: 1, createdAt: -1 });
flag.index({ owner: 1, status: 1 });
flag.index({ priority: 1, status: 1 });
flag.index({ createdAt: -1, _id: -1 });
export default mongoose.model("SupportFlag", flag);
