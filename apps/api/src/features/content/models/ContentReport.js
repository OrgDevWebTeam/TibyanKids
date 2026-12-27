import mongoose from "mongoose";

export const REPORT_REASONS = ["inappropriate", "incorrect", "not_for_age", "other"];
export const REPORT_TEXT_MAX = 500;
export const CONTENT_SCOPE = { $or: [{ contentId: { $type: "objectId" } }, { type: "content" }] };
export const REPORT_TYPES = ["technical", "content", "other"];
// What a teacher can report: never "content", so all of it goes to the Platform Admin
export const TEACHER_REPORT_TYPES = [
  "harassment",
  "parent_behaviour",
  "child_safety",
  "session",
  "technical",
  "other",
];
// An incident takes more words than a problem with a page
export const TEACHER_TEXT_MAX = 2000;
export const SUBJECT_MAX = 120;
export const PROBLEM_MAX = 100;

/** Whether the report is about a piece of content. */
function contentSpecific() {
  return !this.type;
}

// Someone says that a piece of content is wrong or not suitable (SEC-013). The content team reads
// it and closes it: "fixed" (the content was changed or removed) or "dismissed".
const contentReportSchema = new mongoose.Schema(
  {
    contentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Content",
      required: contentSpecific,
      immutable: true,
    },

    // General reports belong to the signed-in family. Keep reporterId exclusive to
    // content reports so its one-open-report index never limits general submissions.
    familyId: { type: mongoose.Schema.Types.ObjectId, ref: "Family", select: false },
    reference: { type: String, immutable: true },
    // The teacher who sent a general report. Not reporterId, for the same reason.
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", select: false },
    type: {
      type: String,
      enum: [...new Set([...REPORT_TYPES, ...TEACHER_REPORT_TYPES])],
      immutable: true,
    },
    problem: { type: String, trim: true, maxlength: PROBLEM_MAX },
    subject: { type: String, trim: true, maxlength: SUBJECT_MAX },
    description: { type: String, trim: true, maxlength: TEACHER_TEXT_MAX },

    // Who reported it. Removed when a parent deletes their account: the report itself stays,
    // because other families may still see the content.
    reporterId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    reporterRole: { type: String, required: true, immutable: true },

    reason: { type: String, enum: REPORT_REASONS, required: contentSpecific, immutable: true },

    details: { type: String, trim: true, maxlength: REPORT_TEXT_MAX, default: "" },

    status: { type: String, enum: ["open", "fixed", "dismissed"], default: "open" },

    // When the reviewer last wrote to the content's author about it, and what (Mohammad,
    // 2026-12-26: a note to the author, not the report itself). For the team only.
    forwardedAt: Date,
    authorNote: { type: String, trim: true, maxlength: REPORT_TEXT_MAX },
    unpublishedAt: Date,
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    decidedAt: { type: Date, default: null },

    // What the content team found, for the team only
    decisionNote: { type: String, trim: true, maxlength: REPORT_TEXT_MAX, default: "" },

    // For a report about the app: the platform admin who handles it, and who gave it to whom
    // (operationalReportController). version refuses a change made from an old page.
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    assignments: {
      type: [
        {
          _id: false,
          by: mongoose.Schema.Types.ObjectId,
          to: mongoose.Schema.Types.ObjectId,
          at: Date,
        },
      ],
      select: false,
      default: undefined,
    },
    version: { type: Number, default: 0 },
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
contentReportSchema.index({ status: 1, assignedTo: 1, createdAt: -1, _id: -1 });

// Legacy content reports may have no reference or a null one.
contentReportSchema.index(
  { reference: 1 },
  { unique: true, partialFilterExpression: { reference: { $type: "string" } } },
);

// Reserve a number atomically across API processes. A failed submission may leave a gap.
contentReportSchema.statics.nextReference = async function () {
  const counter = await this.db
    .collection("counters")
    .findOneAndUpdate(
      { _id: "parentReports" },
      { $inc: { value: 1 } },
      { upsert: true, returnDocument: "after", includeResultMetadata: false },
    );
  return `R-${String(counter.value).padStart(4, "0")}`;
};

const ContentReport = mongoose.model("ContentReport", contentReportSchema);
export default ContentReport;
