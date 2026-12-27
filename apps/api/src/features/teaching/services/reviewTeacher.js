// Who reviews a child's recitations, and who their Arabic reading: one teacher for each subject. The
// first teacher of that subject the child had a one-to-one session with (assignAtStart.js),
// until the parent chooses another of the child's teachers.
// A child without a teacher of the subject: each recitation goes to the teachers whose weekly hours were
// on when it was recorded, or to every teacher when nobody's were, so none is lost. They are not told
// the child's name, and the teacher who opens one has it alone for a while.
import AudioRecording from "../../quran/models/AudioRecording.js";
import Child from "../../children/models/Child.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TeacherAvailability from "../models/TeacherAvailability.js";
import TeacherNote from "../models/TeacherNote.js";
import User from "../../accounts/models/User.js";
import config from "../../../shared/settings/env.js";
import TeacherProfile, { SUBJECTS } from "../models/TeacherProfile.js";
import { ARABIC_SOURCES, WAITING_SOURCES, subjectOf } from "./noteRules.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { clockAt } from "../../../shared/days.js";
import { assignedChildFor, reachableChildren } from "./assignedChild.js";

// How long a shared recitation is kept for the teacher who opened it
const CLAIM_MS = 30 * 60 * 1000;

/** Of these teachers, those who give this subject. One who has not said gives both. */
export async function teachersOf(subject, teacherIds) {
  const others = await TeacherProfile.distinct("teacherId", {
    teacherId: { $in: teacherIds },
    "subjects.0": { $exists: true },
    subjects: { $ne: subject },
  });
  const not = new Set(others.map(String));
  return teacherIds.filter((id) => !not.has(String(id)));
}

/**
 * The teacher who reviews each of these children in this subject, as a Map of ids (text); none: not
 * in the Map.
 */
export async function reviewTeachers(childIds, subject) {
  const [assignments, children] = await Promise.all([
    TeacherAssignment.find({ childId: { $in: childIds }, status: "active" })
      .sort({ startedAt: 1, _id: 1 })
      .select("childId teacherId")
      .lean(),
    Child.find({ _id: { $in: childIds } })
      .select("reviewTeachers")
      .lean(),
  ]);
  const teachers = await User.distinct("_id", {
    _id: { $in: assignments.map(({ teacherId }) => teacherId) },
    role: "teacher",
    status: "active",
  });
  const able = new Set((await teachersOf(subject, teachers)).map(String));
  const chosen = new Map(
    children.map((child) => [String(child._id), child.reviewTeachers?.[subject]]),
  );
  const reviewers = new Map();
  for (const { childId, teacherId } of assignments) {
    const child = String(childId);
    const teacher = String(teacherId);
    if (!able.has(teacher)) continue;
    // The first one, unless the parent's choice is still the child's teacher
    if (!reviewers.has(child) || teacher === String(chosen.get(child))) {
      reviewers.set(child, teacher);
    }
  }
  return reviewers;
}

// Nothing to share when teachers may not listen
const shares = async (teacherId, subject) =>
  config.teacherRecordingAccess && (await teachersOf(subject, [teacherId])).length > 0;

/** Which of these children this teacher had before: a teacher who left a child never gets them back here. */
const leftChildren = (teacherId, childIds) =>
  TeacherAssignment.distinct("childId", {
    teacherId,
    childId: { $in: childIds },
    status: { $ne: "active" },
  });

/** Whether these weekly hours are on at this moment. */
function isOn({ windows, timeZone }, at) {
  const { date, minute } = clockAt(at, timeZone);
  const weekday = weekdayOf(date);
  return windows.some((w) => w.weekday === weekday && w.start <= minute && minute < w.end);
}

/**
 * For recordings of children without a teacher of this subject: a function that gives the ids (text)
 * of the teachers who were available when one was recorded. Never a teacher the child had before.
 */
export async function availableWhenRecorded(subject, recordings) {
  const [hours, left] = await Promise.all([
    TeacherAvailability.find({ "windows.0": { $exists: true } }).lean(),
    TeacherAssignment.find({
      childId: { $in: recordings.map(({ childId }) => childId) },
      status: { $ne: "active" },
    })
      .select("childId teacherId")
      .lean(),
  ]);
  const active = await User.distinct("_id", {
    _id: { $in: hours.map(({ teacherId }) => teacherId) },
    role: "teacher",
    status: "active",
  });
  const able = new Set((await teachersOf(subject, active)).map(String));
  const before = new Set(left.map(({ childId, teacherId }) => `${childId} ${teacherId}`));
  return ({ childId, createdAt }) =>
    hours
      .filter(
        (row) =>
          able.has(String(row.teacherId)) &&
          !before.has(`${childId} ${row.teacherId}`) &&
          isOn(row, createdAt),
      )
      .map(({ teacherId }) => String(teacherId));
}

/** Of these recordings, those that go to this teacher: every teacher's when nobody was available. */
async function sharedWith(teacherId, subject, recordings) {
  if (recordings.length === 0) return [];
  const availableFor = await availableWhenRecorded(subject, recordings);
  return recordings.filter((recording) => {
    const available = availableFor(recording);
    return available.length === 0 || available.includes(String(teacherId));
  });
}

/** The recordings kept now, and their children who may be seen. */
async function keptRecordings(now) {
  const recordings = await AudioRecording.find({ expiresAt: { $gt: now } })
    .select("childId attemptId createdAt")
    .lean();
  const children = await reachableChildren(recordings);
  return { recordings, ids: children.map((child) => child._id) };
}

/** The attempts, of these recordings, that are shared with this teacher: the child has none of this subject. */
async function sharedAttempts(teacherId, subject, { recordings, ids }) {
  const [reviewers, left] = await Promise.all([
    reviewTeachers(ids, subject),
    leftChildren(teacherId, ids),
  ]);
  const before = new Set(left.map(String));
  const waiting = new Set(ids.map(String).filter((id) => !reviewers.has(id) && !before.has(id)));
  const without = recordings.filter(({ childId }) => waiting.has(String(childId)));
  return (await sharedWith(teacherId, subject, without)).map(({ attemptId }) => attemptId);
}

/** Not being reviewed by another teacher at the moment. */
const freeFor = (teacherId, now) => ({
  $or: [
    { claimedBy: null },
    { claimedBy: teacherId },
    { claimedAt: { $lte: new Date(now.getTime() - CLAIM_MS) } },
  ],
});

// The notes of a subject. Every note that is not about an Arabic reading is about the Quran
const about = (subject) => ({
  source: subject === "arabic" ? { $in: ARABIC_SOURCES } : { $nin: ARABIC_SOURCES },
});

/** The open notes of one subject that wait for this teacher, as conditions to match any of. */
async function waitingFor(teacherId, subject, { ids, kept, now }) {
  const reviewers = await reviewTeachers(ids, subject);
  const mine = ids.filter((id) => reviewers.get(String(id)) === String(teacherId));
  const shared =
    kept && (await shares(teacherId, subject))
      ? await sharedAttempts(teacherId, subject, kept)
      : [];
  return [
    { ...about(subject), childId: { $in: mine } },
    {
      attemptId: { $in: shared },
      source: { $in: WAITING_SOURCES.filter((source) => subjectOf(source) === subject) },
      $and: [freeFor(teacherId, now)],
    },
  ];
}

/**
 * What a teacher sees of the notes: `students`, the children assigned to them (a Map by id), and
 * the filters `open` (the notes that wait for them) and `closed` (of their students, and the shared
 * ones they reviewed).
 */
export async function reviewScope(teacherId, now = new Date()) {
  const assignments = await TeacherAssignment.find({ teacherId, status: "active" })
    .select("childId")
    .lean();
  const students = await reachableChildren(assignments);
  const ids = students.map((child) => child._id);
  const kept = config.teacherRecordingAccess ? await keptRecordings(now) : null;
  const waiting = await Promise.all(
    SUBJECTS.map((subject) => waitingFor(teacherId, subject, { ids, kept, now })),
  );
  return {
    students: new Map(students.map((child) => [String(child._id), child])),
    open: { status: "open", $or: waiting.flat() },
    closed: {
      status: "closed",
      $or: [{ childId: { $in: ids } }, { decidedBy: teacherId, claimedBy: teacherId }],
    },
  };
}

/**
 * The child of a note this teacher may open now, or null. `shared`: the child is not theirs, so the
 * teacher is not told who it is. Opening a shared note keeps it for this teacher for a while.
 */
export async function reviewAccess(teacherId, note, now = new Date()) {
  const me = String(teacherId);
  const assigned = await assignedChildFor(teacherId, note.childId);
  if (note.status === "closed" && assigned) return { child: assigned.child, shared: false };

  const [child] = await reachableChildren([note]);
  if (!child) return null;
  if (note.status === "closed") {
    // A shared one they reviewed. Not one of a child who was their student before
    const theirs = String(note.decidedBy) === me && String(note.claimedBy) === me;
    return theirs ? { child, shared: true } : null;
  }

  const subject = subjectOf(note.source);
  const reviewer = (await reviewTeachers([note.childId], subject)).get(String(note.childId));
  if (assigned && reviewer === me) return { child, shared: false };

  // Opened while it was shared: the teacher can finish it, also when the child got a teacher since
  const isShared = async () => {
    const recordings = await AudioRecording.find({
      attemptId: note.attemptId,
      expiresAt: { $gt: now },
    })
      .select("childId attemptId createdAt")
      .lean();
    return (await sharedWith(teacherId, subject, recordings)).length > 0;
  };
  const started =
    String(note.claimedBy) === me && now.getTime() - note.claimedAt.getTime() < CLAIM_MS;
  const open =
    started ||
    (!reviewer &&
      WAITING_SOURCES.includes(note.source) &&
      (await shares(teacherId, subject)) &&
      (await leftChildren(teacherId, [note.childId])).length === 0 &&
      (await isShared()));
  if (!open) return null;
  const { matchedCount } = await TeacherNote.updateOne(
    { _id: note._id, status: "open", ...freeFor(teacherId, now) },
    { $set: { claimedBy: teacherId, claimedAt: now } },
  );
  return matchedCount === 1 ? { child, shared: true } : null;
}
