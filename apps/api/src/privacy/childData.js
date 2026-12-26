// Every collection that holds a child's data (BE-13, SEC-015), in one list. The family export, the
// deletion of a child and the deletion of a family all go through it, so they can never disagree
// about where a child's data is.
//
// Rule: a new model with a childId must be added here, or the child's data would be left behind
// when the child is deleted. A test checks every model against this list.
//
// Not in the list, on purpose: Child itself (found by its _id and deleted last), User and Family
// (the parent's, see the family deletion), and AuditEvent (append-only, ids only).
import FaithAttempt from "../Models/FaithAttempt.js";
import ArabicAttempt from "../Models/ArabicAttempt.js";
import Assessment from "../Models/Assessment.js";
import AudioRecording from "../Models/AudioRecording.js";
import Booking from "../Models/Booking.js";
import ChildReflection from "../Models/ChildReflection.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import DailyPlan from "../Models/DailyPlan.js";
import DailySummary from "../Models/DailySummary.js";
import EvidenceEvent from "../Models/EvidenceEvent.js";
import GroupEnrollment from "../Models/GroupEnrollment.js";
import GrowthState from "../Models/GrowthState.js";
import LearnerProfile from "../Models/LearnerProfile.js";
import Notification from "../Models/Notification.js";
import ParentObservation from "../Models/ParentObservation.js";
import PlanetTime from "../Models/PlanetTime.js";
import Progress from "../Models/Progress.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import QuranLesson from "../Models/QuranLesson.js";
import QuranSession from "../Models/QuranSession.js";
import RewardEvent from "../Models/RewardEvent.js";
import SessionNote from "../Models/SessionNote.js";
import SessionRecording from "../Models/SessionRecording.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import TeacherMessage from "../Models/TeacherMessage.js";
import TeacherNote from "../Models/TeacherNote.js";
import WeeklyInsight from "../Models/WeeklyInsight.js";

/**
 * Model     the collection, found by the child's id (childId)
 * hide      fields the family export leaves out: they help an attacker, never the parent
 * onDelete  "delete" removes the records with the child; "keep" leaves them as history
 */
export const CHILD_DATA = Object.freeze([
  // Recitation and learning
  { Model: QuranAttempt, hide: [], onDelete: "delete" },
  { Model: QuranSession, hide: [], onDelete: "delete" },
  { Model: QuranLesson, hide: [], onDelete: "delete" },
  { Model: FaithAttempt, hide: [], onDelete: "delete" },
  { Model: ArabicAttempt, hide: [], onDelete: "delete" },
  { Model: Assessment, hide: [], onDelete: "delete" },
  { Model: Progress, hide: [], onDelete: "delete" },
  { Model: LearnerProfile, hide: [], onDelete: "delete" },
  // The files go first, through discardChildRecordings. storageKey is the name of the encrypted file.
  { Model: AudioRecording, hide: ["storageKey"], onDelete: "delete" },

  // Family loop and growth
  { Model: TaskAssignment, hide: [], onDelete: "delete" },
  { Model: ParentObservation, hide: [], onDelete: "delete" },
  { Model: ChildReflection, hide: [], onDelete: "delete" },
  { Model: EvidenceEvent, hide: [], onDelete: "delete" },
  { Model: GrowthState, hide: [], onDelete: "delete" },
  { Model: RewardEvent, hide: [], onDelete: "delete" },

  // Plans, summaries and the parent's inbox. A notification may have no child: the family
  // deletion also removes the parent's notifications by userId.
  { Model: PlanetTime, hide: [], onDelete: "delete" },
  { Model: DailyPlan, hide: [], onDelete: "delete" },
  { Model: DailySummary, hide: [], onDelete: "delete" },
  { Model: WeeklyInsight, hide: [], onDelete: "delete" },
  { Model: Notification, hide: [], onDelete: "delete" },

  // Teachers
  { Model: TeacherAssignment, hide: [], onDelete: "delete" },
  { Model: SessionNote, hide: [], onDelete: "delete" },
  // The voice files go first, as for recordings
  {
    Model: TeacherNote,
    hide: ["claimedBy", "claimedAt", "voice.storageKey", "voice.sha256"],
    onDelete: "delete",
  },
  { Model: TeacherMessage, hide: ["voice.storageKey", "voice.sha256"], onDelete: "delete" },
  // The meeting link is also the way into the next lesson, so it stays out of a file
  { Model: Booking, hide: ["meetingUrl"], onDelete: "delete" },
  // The videos of the child's group sessions (GroupRecording) have no childId, as several children
  // are in each: removeChildSessionVideos deletes them first, found through these seats
  { Model: GroupEnrollment, hide: [], onDelete: "delete" },
  // The session videos go first, through removeChildSessionVideos. The video itself is not in the
  // export: the parent watches it in Past sessions.
  { Model: SessionRecording, hide: ["storageKey"], onDelete: "delete" },

  // Proof that the parent gave consent. Kept until the PM decides (BE-13, decision 3).
  { Model: ConsentRecord, hide: [], onDelete: "keep" },
]);
