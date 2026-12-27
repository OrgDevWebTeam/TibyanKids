// What "My students" shows next to each child (FE-08, design section 12): where they are in the
// Quran, the last review and how many messages the teacher wrote. The caller has already checked
// that the teacher may see these children (security gate 2).
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import QuranSession from "../../quran/models/QuranSession.js";
import TeacherMessage from "../models/TeacherMessage.js";
import TeacherNote from "../models/TeacherNote.js";
import { ARABIC_SOURCES } from "./noteRules.js";
import { currentPlace, surahName } from "../../quran/services/quranProgress.js";

/** The newest record of each child, as a Map by the child's id. */
async function newestOf(Model, filter, date, fields) {
  const found = await Model.aggregate([
    { $match: filter },
    { $project: Object.fromEntries(["childId", date, ...fields].map((name) => [name, 1])) },
    { $sort: { childId: 1, [date]: -1, _id: -1 } },
    { $group: { _id: "$childId", newest: { $first: "$$ROOT" } } },
  ]);
  return new Map(found.map(({ _id, newest }) => [String(_id), newest]));
}

/** Where the child stopped in the Quran. */
const placeView = (place) =>
  place && { surah: place.surah, name: surahName(place.surah), ayah: place.ayah };

/** The teacher's last review. */
const reviewView = (note) =>
  note && {
    surah: note.surah,
    name: surahName(note.surah),
    ayah: note.ayah,
    decision: note.decision,
    reviewedAt: note.decidedAt,
  };

/** The summaries of these children for this teacher, as a Map by the child's id. */
export async function studentSummaries(teacherId, childIds) {
  const theirs = { childId: { $in: childIds } };
  const [sessions, attempts, reviews, sent] = await Promise.all([
    newestOf(QuranSession, theirs, "createdAt", ["surah", "status", "currentAyah", "endedAt"]),
    // The same rule as the parent's Quran progress: a recording nobody could judge does not count
    newestOf(QuranAttempt, { ...theirs, teacherDecision: { $ne: "poor_audio" } }, "createdAt", [
      "surah",
      "ayah",
      "result.decision",
      "teacherDecision",
      "aiFailure",
    ]),
    newestOf(
      TeacherNote,
      { ...theirs, status: "closed", attemptId: { $ne: null }, source: { $nin: ARABIC_SOURCES } },
      "decidedAt",
      ["surah", "ayah", "decision"],
    ),
    TeacherMessage.aggregate([
      { $match: { ...theirs, teacherId, from: "teacher" } },
      { $group: { _id: "$childId", count: { $sum: 1 } } },
    ]),
  ]);
  const messages = new Map(sent.map(({ _id, count }) => [String(_id), count]));
  return new Map(
    childIds.map(String).map((id) => [
      id,
      {
        current: placeView(currentPlace(sessions.get(id), attempts.get(id))),
        lastReview: reviewView(reviews.get(id)) ?? null,
        messagesSent: messages.get(id) ?? 0,
      },
    ]),
  );
}
