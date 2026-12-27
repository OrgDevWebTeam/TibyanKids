// What teachers said about a child's Arabic reading, for the parent
import TeacherNote from "../../teaching/models/TeacherNote.js";
import User from "../../accounts/models/User.js";
import AppError from "../../../shared/AppError.js";
import { voiceView } from "../../../shared/storage/voiceFiles.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { readingText } from "../services/arabicItems.js";
import { ARABIC_SOURCES } from "../../teaching/services/noteRules.js";

const MAX_REVIEWS = 20;

/** GET /children/:id/arabic-reviews */
export async function listArabicReviews(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  const mine = { childId: child._id, source: { $in: ARABIC_SOURCES } };
  const [waiting, reviews] = await Promise.all([
    TeacherNote.find({ ...mine, status: "open" })
      .sort({ createdAt: -1, _id: -1 })
      .limit(MAX_REVIEWS)
      .lean(),
    TeacherNote.find({ ...mine, status: "closed" })
      .sort({ decidedAt: -1, _id: -1 })
      .limit(MAX_REVIEWS)
      .lean(),
  ]);
  // The name only: never a teacher's email
  const teachers = await User.find({ _id: { $in: reviews.map((note) => note.decidedBy) } })
    .select("name")
    .lean();
  const names = new Map(teachers.map(({ _id, name }) => [String(_id), name ?? null]));

  const reading = ({ _id, stage, itemCode }) => ({
    id: _id,
    stage,
    text: readingText(stage, itemCode),
  });
  res.status(200).json({
    status: "success",
    waiting: waiting.map((note) => ({ ...reading(note), recordedAt: note.createdAt })),
    reviews: reviews.map((note) => ({
      ...reading(note),
      decision: note.decision,
      attemptId: note.attemptId,
      comment: note.comment ?? null,
      voice: voiceView(note.voice),
      teacherName: names.get(String(note.decidedBy)) ?? null,
      reviewedAt: note.decidedAt,
    })),
  });
}
