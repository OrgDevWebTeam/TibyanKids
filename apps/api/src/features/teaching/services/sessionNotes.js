// The session notes job (BE-10): makes the teacher notes of every Quran session that has ended,
// once. The rules are in noteRules.js.
import { createHmac } from "node:crypto";
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import QuranSession from "../../quran/models/QuranSession.js";
import TeacherNote from "../models/TeacherNote.js";
import { limitsOfFamily } from "../../billing/services/planLimits.js";
import { tellRecitationsToReview } from "./teacherNotices.js";
import { dropUnreviewedRecordings } from "../../../shared/storage/recordingRemoval.js";
import { notesFor } from "./noteRules.js";

const EVERY_MS = 5 * 60 * 1000;

// The review sample's key is made from JWT_SECRET with a label of its own
const sampleKey = createHmac("sha256", config.jwtSecret).update("review-sample").digest();

/** Makes the notes of one ended session. Gives back how many notes were new. */
async function noteSession(session, percent) {
  // Without teacher review in the plan there is no note, and so no recording is kept either
  const { teacherReview } = await limitsOfFamily(session.familyId);
  const found = teacherReview ? notesFor(session, { percent, key: sampleKey }) : [];
  const notes = found.map((note) => ({
    ...note,
    familyId: session.familyId,
    childId: session.childId,
  }));
  let made = 0;
  for (const note of notes) {
    try {
      await TeacherNote.create(note);
      made += 1;
    } catch (error) {
      // Made by an earlier run that stopped before marking the session
      if (error.code !== 11000) throw error;
    }
  }
  // Before the session is marked, so a run that stops here tells them the next time. A session that
  // only ran out of time has no recitation to review.
  if (notes.some((note) => note.attemptId)) await tellRecitationsToReview(session);
  // Only the recordings a teacher reviews are kept. It never throws.
  await dropUnreviewedRecordings(session);
  await QuranSession.updateOne({ _id: session._id }, { $set: { notesMadeAt: new Date() } });
  return made;
}

/** Notes every ended session that has none yet. Gives back how many notes were made. */
export async function makeSessionNotes({ percent = settings.reviewSamplePercent } = {}) {
  const ended = await QuranSession.find({
    status: { $in: ["completed", "incomplete"] },
    notesMadeAt: null,
  }).lean();
  let made = 0;
  for (const session of ended) {
    try {
      made += await noteSession(session, percent);
    } catch (error) {
      // One session's problem must not stop the others. Ids only in the log.
      console.error(`Notes for Quran session ${session._id} failed: ${error.message}`);
    }
  }
  return made;
}

/** One run of the job; an error is only logged. */
async function runSafely() {
  try {
    await makeSessionNotes();
  } catch (error) {
    console.error(`Session notes failed: ${error.message}`);
  }
}

/** Runs the job now and then. */
export function startSessionNotes() {
  runSafely();
  setInterval(runSafely, EVERY_MS).unref();
}
