import mongoose from "mongoose";

// A teacher says the Quran content of an ayah is wrong: its text or tashkeel, its reference audio,
// or something not suitable for children (Figma "Teacher dashboard", 11 · Recitation review, Flag
// content). The content team checks it. It names the ayah and the teacher only, never a child.
// Lessons and stories are reported through ContentReport; ayat are not Content documents.

export const QURAN_REPORT_REASONS = ["verse_text", "reference_audio", "inappropriate", "other"];
export const QURAN_REPORT_DETAILS_MAX = 500;

const quranReportSchema = new mongoose.Schema(
  {
    surah: { type: Number, required: true, min: 1, max: 114, immutable: true },
    ayah: { type: Number, required: true, min: 1, immutable: true },
    reason: { type: String, enum: QURAN_REPORT_REASONS, required: true, immutable: true },
    details: { type: String, trim: true, maxlength: QURAN_REPORT_DETAILS_MAX, default: "" },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    reporterRole: { type: String, required: true, immutable: true },
    status: { type: String, enum: ["open", "fixed", "dismissed"], default: "open" },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One open report per teacher and ayah, so one complaint cannot fill the team's list
quranReportSchema.index(
  { surah: 1, ayah: 1, reporterId: 1 },
  { unique: true, partialFilterExpression: { status: "open" } },
);
quranReportSchema.index({ status: 1, _id: -1 });

const QuranReport = mongoose.model("QuranReport", quranReportSchema);
export default QuranReport;
