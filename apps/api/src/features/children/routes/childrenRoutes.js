import {
  getPlanets,
  getFaithLesson,
  answerFaith,
  getCharacterLesson,
  answerCharacter,
  completeCharacter,
  completeFaith,
} from "../../content/controllers/faithController.js";
import {
  faithAnswerSchema,
  lessonDoneSchema,
} from "../../content/validation/contentMaterialValidation.js";
import { addPlanetTime, getPlanetTime } from "../../progress/controllers/planetTimeController.js";
import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import loadFamily from "../../../shared/middleware/loadFamily.js";
import openChild from "../../../shared/middleware/openChild.js";
import validate from "../../../shared/middleware/validate.js";
import {
  petSchema,
  createChildSchema,
  updateChildSchema,
  childPinSchema,
  deleteChildSchema,
} from "../validation/childValidation.js";
import {
  setPet,
  createChild,
  listChildren,
  getChild,
  updateChild,
  archiveChild,
  deleteChild,
} from "../controllers/childrenController.js";
import {
  apiLimiter,
  messageLimiter,
  uploadLimiter,
} from "../../../shared/middleware/rateLimiter.js";
import audioUpload from "../../../shared/middleware/audioUpload.js";
import { createRecitationAttempt } from "../../quran/controllers/recitationController.js";
import { getChildRewards } from "../../progress/controllers/rewardController.js";
import { getGrowth } from "../../progress/controllers/growthController.js";
import { getChildStatus } from "../controllers/childStatusController.js";
import {
  recitationAttemptSchema,
  startSessionSchema,
  countAttemptSchema,
} from "../../quran/validation/recitationValidation.js";
import {
  startSession,
  continueSession,
  getCurrentSession,
  countAttempt,
} from "../../quran/controllers/quranSessionController.js";
import {
  getPlanetTask,
  listChildTasks,
  finishChildSuggestion,
  observeChildTask,
  reflectChildTask,
  addChildTaskNote,
} from "../../tasks/controllers/taskController.js";

import { completeChildStory } from "../../tasks/controllers/storyController.js";
import { completeStorySchema } from "../../tasks/validation/storyValidation.js";
import photoUpload from "../../../shared/middleware/photoUpload.js";
import {
  saveChildPhoto,
  getChildPhoto,
  deleteChildPhoto,
} from "../controllers/childPhotoController.js";
import { listArabicReviews } from "../../arabic/controllers/arabicReviewController.js";
import {
  getReviewTeacher,
  saveReviewTeacher,
} from "../../teaching/controllers/reviewTeacherController.js";
import { getChildTeacherPhoto } from "../../teaching/controllers/teacherPhotoController.js";
import {
  createRecordingLink,
  playReviewVoice,
} from "../../quran/controllers/recordingController.js";
import { getNameClip } from "../controllers/childNameClipController.js";
import { createChildLogin, endChildLogins } from "../controllers/childLoginController.js";
import {
  getChildPin,
  setChildPin,
  removeChildPin,
  verifyChildPin,
} from "../controllers/childPinController.js";
import {
  getPlacements,
  startPlacement,
  answerPlacement,
  readPlacement,
} from "../../placement/controllers/placementController.js";
import {
  startPlacementSchema,
  placementAnswerSchema,
  placementReadingSchema,
} from "../../placement/validation/placementValidation.js";
import { listChildSummaries } from "../../accounts/controllers/notificationController.js";

import {
  getWeekOverview,
  getWeeklyInsight,
  listWeeklyInsightHistory,
} from "../../progress/controllers/weeklyInsightController.js";

import {
  finishSuggestionSchema,
  observeTaskSchema,
  planetTaskSchema,
  reflectTaskSchema,
  additionalNoteSchema,
} from "../../tasks/validation/taskValidation.js";

import { getLearnerProfile } from "../../progress/controllers/learnerController.js";
import { getQuranProgress } from "../../quran/controllers/quranProgressController.js";
import { getToday } from "../../tasks/controllers/plannerController.js";
import {
  listArabicItems,
  completeLetter,
  readWord,
  readSentence,
  answerMeaning,
  getArabicProgress,
  answerQuestion,
} from "../../arabic/controllers/arabicController.js";
import { getArabicToday } from "../../arabic/controllers/arabicTodayController.js";
import {
  arabicStepSchema,
  arabicMeaningSchema,
  arabicQuestionSchema,
} from "../../arabic/validation/arabicValidation.js";
import { listChildBookings, createBooking } from "../../teaching/controllers/bookingController.js";
import {
  listChildTeachers,
  getChildTeacherProfile,
} from "../../teaching/controllers/teacherListController.js";
import { cancelBooking, cancelLesson } from "../../teaching/controllers/lessonCancelController.js";
import {
  createBookingSchema,
  readSessionNotesSchema,
  sessionNoteSchema,
  reviewTeacherSchema,
} from "../../teaching/validation/teacherValidation.js";
import {
  listChildGroupSessions,
  enrollChild,
  leaveGroupSession,
  childGroupRoom,
} from "../../teaching/controllers/familyGroupSessionController.js";
import {
  readSessionNotes,
  replyToSessionNote,
} from "../../teaching/controllers/sessionNoteController.js";
import { listPastSessions } from "../controllers/childHistoryController.js";
import { createGroupRecordingLink } from "../../teaching/controllers/groupRecordingController.js";
import { createLessonRecordingLink } from "../../teaching/controllers/sessionVideoController.js";
import {
  listParentMessages,
  sendParentMessage,
  readParentMessages,
  playParentVoice,
} from "../../teaching/controllers/messageController.js";
import { messageSchema, readMessagesSchema } from "../../teaching/validation/messageValidation.js";
import { parentRoom } from "../../teaching/controllers/lessonRoomController.js";
import audited, { param } from "../../../shared/middleware/audited.js";

const router = Router();
router.use(apiLimiter);

// A child's own login gets no further than the list in src/shared/security/childAccess.js

router.use(authenticate, authorize("parent", "child"), loadFamily);
// A child the plan has no place for is locked
router.use("/:id", openChild);

router.post(
  "/",
  validate(createChildSchema),
  audited("child.created", (_req, body) => ({ target: { type: "Child", id: body.child._id } })),
  createChild,
);
router.get("/", listChildren);
router.get("/:id", getChild);
router.patch(
  "/:id",
  validate(updateChildSchema),
  audited("child.updated", (req, _body, fields) => ({
    ...param("Child", "id")(req),
    meta: { field: fields.join(",").slice(0, 200) },
  })),
  updateChild,
);
router.patch("/:id/archive", audited("child.archived", param("Child", "id")), archiveChild);
// BE-13: delete a child and all their data, for good
router.delete("/:id", validate(deleteChildSchema), deleteChild);
// The Growth Map of one child (API-004)
router.get("/:id/growth", getGrowth);
// Child status at a glance for the parent dashboard
router.get("/:id/status", getChildStatus);
// XP, level and streak (FR-GAM-001)
router.get("/:id/rewards", getChildRewards);
// The family loop: tasks, a parent's observation, the child's reflection (FR-FAM-001 to FR-FAM-003, API-005)
router.get("/:id/tasks", listChildTasks);
// The task shown after a planet's lesson
router.post("/:id/tasks/after-planet", validate(planetTaskSchema), getPlanetTask);
router.put("/:id/pet", validate(petSchema), setPet);
router.get("/:id/planet-progress", getPlanets);
// The minutes a day the plan gives on a planet
router.get("/:id/planet-time/:planet", getPlanetTime);
router.post("/:id/planet-time/:planet", addPlanetTime);
router.get("/:id/faith/lesson", getFaithLesson);
router.post("/:id/faith/questions/:code/answer", validate(faithAnswerSchema), answerFaith);
router.post("/:id/faith/lesson/complete", validate(lessonDoneSchema), completeFaith);
router.get("/:id/character/lesson", getCharacterLesson);
router.post("/:id/character/lesson/complete", validate(lessonDoneSchema), completeCharacter);
router.post("/:id/character/questions/:code/answer", validate(faithAnswerSchema), answerCharacter);
router.post("/:id/tasks/:assignmentId/observe", validate(observeTaskSchema), observeChildTask);
// A suggestion for the parent (a family task, or a story's): the parent did it
router.post(
  "/:id/tasks/:assignmentId/done",
  authorize("parent"),
  validate(finishSuggestionSchema),
  finishChildSuggestion,
);
router.patch(
  "/:id/tasks/:assignmentId/observation",
  authorize("parent"),
  validate(additionalNoteSchema),
  addChildTaskNote,
);
router.post("/:id/tasks/:assignmentId/reflect", validate(reflectTaskSchema), reflectChildTask);
// A child finishes a story and receives its task (FR-STORY-002)
router.post("/:id/stories/:storyId/complete", validate(completeStorySchema), completeChildStory);
// One recorded ayah (multipart: audio, clientAttemptId, surah, ayah, level)
router.post(
  "/:id/recitation-attempts",
  uploadLimiter,
  audioUpload,
  validate(recitationAttemptSchema),
  createRecitationAttempt,
);
// A Quran session: a surah ayah by ayah, 10 minutes at most, with saved attempts (BE-02)
router.post("/:id/quran-sessions", validate(startSessionSchema), startSession);
router.post("/:id/quran-sessions/continue", continueSession);
router.get("/:id/quran-sessions/current", getCurrentSession);
router.post("/:id/quran-sessions/:sessionId/attempts", validate(countAttemptSchema), countAttempt);
// A short-lived token to listen to the recording of one attempt (SEC-003)
router.post("/:id/recitation-attempts/:attemptId/recording-link", createRecordingLink);
// What the teacher said about that recording, when they left a voice
router.get(
  "/:id/recitation-attempts/:attemptId/review-voice",
  authorize("parent"),
  playReviewVoice,
);
// The child's profile picture
router.get("/:id/photo", getChildPhoto);
router.put(
  "/:id/photo",
  uploadLimiter,
  photoUpload,
  audited("child.photo_changed", param("Child", "id")),
  saveChildPhoto,
);
router.delete("/:id/photo", audited("child.photo_removed", param("Child", "id")), deleteChildPhoto);
// The pet's welcome with the child's name, in Arabic or English (the Quran planet)
router.get("/:id/name-clip", getNameClip);
// The child's PIN for the profile picker (FR-AUTH-002)
router.get("/:id/pin", getChildPin);
router.put(
  "/:id/pin",
  validate(childPinSchema),
  audited("child.pin_changed", param("Child", "id")),
  setChildPin,
);
router.delete("/:id/pin", audited("child.pin_removed", param("Child", "id")), removeChildPin);
router.post("/:id/pin/verify", validate(childPinSchema), verifyChildPin);
// The QR that signs the child in on their own device, and signing them out everywhere
router.post("/:id/child-login", createChildLogin);
router.delete("/:id/child-login", endChildLogins);
// Where the child stands: levels, last ayah, repeated mistakes (BE-03)
router.get("/:id/profile", getLearnerProfile);
// The parent's Quran progress tab: surahs, current ayah, teacher reviews (SCR-P05)
router.get("/:id/quran-progress", getQuranProgress);
router.get("/:id/arabic-reviews", listArabicReviews);
// The child's plan for today, each item with the rule that chose it (BE-04)
router.get("/:id/today", getToday);
// The child's teachers and weekly lessons (BE-08)
router.get("/:id/teachers", listChildTeachers);
// Which of them reviews the child's recitations
router.get("/:id/review-teacher", getReviewTeacher);
router.put("/:id/review-teacher", validate(reviewTeacherSchema), saveReviewTeacher);
// One of the child's teachers' profile, read before booking (FE-08)
router.get("/:id/teachers/:teacherId/profile", getChildTeacherProfile);
router.get("/:id/teachers/:teacherId/photo", getChildTeacherPhoto);
// Messages with the teacher, as text or voice (multipart, the sound in "audio")
router.get("/:id/teachers/:teacherId/messages", listParentMessages);
router.post(
  "/:id/teachers/:teacherId/messages",
  messageLimiter,
  audioUpload,
  validate(messageSchema),
  audited("message.sent", param("Child", "id")),
  sendParentMessage,
);
router.patch(
  "/:id/teachers/:teacherId/messages/read",
  validate(readMessagesSchema),
  readParentMessages,
);
router.get("/:id/teachers/:teacherId/messages/:messageId/voice", playParentVoice);
router.get("/:id/bookings", listChildBookings);
// The lessons and group sessions the child already had
router.get("/:id/sessions/past", listPastSessions);
// A link to watch the video of a past lesson, which works for a few hours
router.post("/:id/bookings/:bookingId/lessons/:date/recording-link", createLessonRecordingLink);
// The parent saw the teachers' notes about the child's sessions
router.patch(
  "/:id/session-notes/read",
  authorize("parent"),
  validate(readSessionNotesSchema),
  readSessionNotes,
);
// The parent's one reply to a teacher's note about a session
router.post(
  "/:id/session-notes/:noteId/reply",
  authorize("parent"),
  validate(sessionNoteSchema),
  audited("message.sent", param("Child", "id")),
  replyToSessionNote,
);
router.post(
  "/:id/bookings",
  validate(createBookingSchema),
  audited("booking.requested", (_req, body) => ({
    target: { type: "Booking", id: body.booking.id },
  })),
  createBooking,
);
// The weekly lesson for good, or only the lesson of one date; until 15 minutes before
router.patch(
  "/:id/bookings/:bookingId/cancel",
  audited("booking.cancelled", param("Booking", "bookingId")),
  cancelBooking,
);
router.patch(
  "/:id/bookings/:bookingId/lessons/:date/cancel",
  audited("booking.cancelled", (req) => ({
    ...param("Booking", "bookingId")(req),
    meta: { reason: `one lesson, ${req.params.date}` },
  })),
  cancelLesson,
);
// The Google Meet link of a lesson, around its time only (BE-09)
router.post("/:id/bookings/:bookingId/room", parentRoom);
// Group sessions of the child's teachers (FE-08)
router.get("/:id/group-sessions", listChildGroupSessions);
router.post(
  "/:id/group-sessions/:sessionId/enroll",
  audited("group_session.joined", param("GroupSession", "sessionId")),
  enrollChild,
);
router.patch(
  "/:id/group-sessions/:sessionId/leave",
  audited("group_session.left", param("GroupSession", "sessionId")),
  leaveGroupSession,
);
router.post("/:id/group-sessions/:sessionId/room", childGroupRoom);
router.post("/:id/group-sessions/:sessionId/recording-link", createGroupRecordingLink);
// The Arabic track: letters, words and sentences read aloud (AI checks), meanings (BE-07)
router.get("/:id/arabic/items", listArabicItems);
// The Arabic planet's day: the child's level and today's items
router.get("/:id/arabic/today", getArabicToday);
router.get("/:id/arabic/progress", getArabicProgress);
router.post("/:id/arabic/letters/:code/complete", validate(arabicStepSchema), completeLetter);
router.post(
  "/:id/arabic/words/:code/attempts",
  uploadLimiter,
  audioUpload,
  validate(arabicStepSchema),
  readWord,
  readSentence,
);
router.post(
  "/:id/arabic/sentences/:code/attempts",
  uploadLimiter,
  audioUpload,
  validate(arabicStepSchema),
  readSentence,
);
router.post("/:id/arabic/meanings/:code/answer", validate(arabicMeaningSchema), answerMeaning);
// A letter's question from the content file, or a question of the day the app makes
router.post("/:id/arabic/questions/:code/answer", validate(arabicQuestionSchema), answerQuestion);
// The child's daily summaries (BE-11, FR-PAR-004)
router.get("/:id/summaries", listChildSummaries);

router.get("/:id/insights/weekly", getWeeklyInsight);
router.get("/:id/insights/weekly/overview", getWeekOverview);
router.get("/:id/insights/weekly/history", listWeeklyInsightHistory);
// The placement test: an Arabic part, then a Quran part. The API gives one item at a time (BE-05)
router.get("/:id/placement", getPlacements);
router.post("/:id/placement", validate(startPlacementSchema), startPlacement);
router.post(
  "/:id/placement/:assessmentId/answers",
  validate(placementAnswerSchema),
  answerPlacement,
);
// A word or an ayah read aloud: checked by the AI, the audio is never kept
router.post(
  "/:id/placement/:assessmentId/readings/:code",
  uploadLimiter,
  audioUpload,
  validate(placementReadingSchema),
  readPlacement,
);

export default router;
