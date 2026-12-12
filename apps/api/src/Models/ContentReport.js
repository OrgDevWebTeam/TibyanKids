import mongoose from "mongoose";

export const REPORT_REASONS = ["inappropriate", "incorrect", "not_for_age", "other"];
export const REPORT_TEXT_MAX = 500;

// Someone says that a piece of content is wrong or not suitable (SEC-013). The content team reads
// it and closes it: "fixed" (the content was changed or removed) or "dismissed".
const contentReportSchema = new mongoose.Schema(
  {
    contentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Content",
      required: true,
      immutable: true,
    },

    // Who reported it. Removed when a parent deletes their account: the report itself stays,
    // because other families may still see the content.
    reporterId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    reporterRole: { type: String, required: true, immutable: true },

    reason: { type: String, enum: REPORT_REASONS, required: true, immutable: true },

    details: { type: String, trim: true, maxlength: REPORT_TEXT_MAX, default: "" },

    status: { type: String, enum: ["open", "fixed", "dismissed"], default: "open" },

    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    decidedAt: { type: Date, default: null },

    // What the content team found, for the team only
    decisionNote: { type: String, trim: true, maxlength: REPORT_TEXT_MAX, default: "" },
  },
  { timestamps: true },
);

// One open report per person and piece of content, so nobody can fill the list with one complaint
contentReportSchema.index(
  { contentId: 1, reporterId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "open", reporterId: { $type: "objectId" } },
  },
);
contentReportSchema.index({ status: 1, _id: -1 });

const ContentReport = mongoose.model("ContentReport", contentReportSchema);
export default ContentReport;
