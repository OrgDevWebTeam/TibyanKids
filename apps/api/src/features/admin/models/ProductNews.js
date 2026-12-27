// One email a platform admin wrote (docs/contracts/admin-emails.md), product news or a message, and how
// far its sending is. Who gets it is kept only until it is sent; then only how many.
import mongoose from "mongoose";

/** The longest a part can be. */
export const NEWS_LIMITS = Object.freeze({
  subject: 120,
  body: 3000,
  label: 40,
  url: 500,
  people: 100,
});

/** A required text that cannot change later. */
const text = (max) => ({ type: String, required: true, maxlength: max, immutable: true });

const productNewsSchema = new mongoose.Schema(
  {
    // news: only to people who turned product news on. offer: a coupon, to everyone chosen who did not
    // stop offers. message: about someone's account
    kind: { type: String, enum: ["news", "offer", "message"], default: "news", immutable: true },
    audience: {
      type: String,
      enum: ["all", "plans", "people"],
      default: "all",
      immutable: true,
    },
    // The accounts it goes to, until it is sent. null: everyone who has product news on
    to: { type: [mongoose.Schema.Types.ObjectId], default: null },
    // What the email says about a coupon, as it was then
    coupon: {
      type: new mongoose.Schema(
        {
          code: { type: String, required: true },
          percent: { type: Number, required: true },
          plans: { type: [String], default: [] },
          endsAt: { type: Date, default: null },
          limited: { type: Boolean, default: false },
        },
        { _id: false },
      ),
      default: null,
      immutable: true,
    },
    subject: text(NEWS_LIMITS.subject),
    body: text(NEWS_LIMITS.body),
    link: {
      type: new mongoose.Schema(
        {
          label: text(NEWS_LIMITS.label),
          url: text(NEWS_LIMITS.url),
        },
        { _id: false },
      ),
      default: null,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // stopped: the email provider did not work for days (src/features/admin/services/productNews.js)
    status: { type: String, enum: ["sending", "sent", "stopped"], default: "sending" },
    // How many it was for when it was sent
    total: { type: Number, min: 0, required: true },
    sent: { type: Number, min: 0, default: 0 },
    failed: { type: Number, min: 0, default: 0 },
    // Accounts are emailed in the order of their ids: everyone up to this one is done
    lastUserId: { type: mongoose.Schema.Types.ObjectId, default: null },
    // The server that is sending it now, so two never do
    holder: { type: String, default: null },
    heldUntil: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
productNewsSchema.index({ status: 1 });
productNewsSchema.index({ createdAt: -1 });

export default mongoose.model("ProductNews", productNewsSchema);
