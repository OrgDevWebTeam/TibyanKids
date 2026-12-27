import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import validate from "../../../shared/middleware/validate.js";
import {
  apiLimiter,
  messageLimiter,
  uploadLimiter,
  voiceLimiter,
} from "../../../shared/middleware/rateLimiter.js";
import audioUpload from "../../../shared/middleware/audioUpload.js";
import photoUpload from "../../../shared/middleware/photoUpload.js";
import { reportQuranAyah } from "../../quran/controllers/quranReportController.js";
import { quranReportSchema } from "../../quran/validation/quranReportValidation.js";
import { submitReport } from "../../content/controllers/contentReportController.js";
import { teacherReportSchema } from "../../content/validation/reportValidation.js";
import {
  availabilitySchema,
  noteDecisionSchema,
  assignLevelSchema,
  memorizedSurahSchema,
  levelUpConfirmationSchema,
  teacherSettingsSchema,
  meetingLinkSchema,
  acceptBookingSchema,
  lessonTopicSchema,
  sessionNoteSchema,
} from "../validation/teacherValidation.js";
import { teacherProfileSchema } from "../validation/teacherProfileValidation.js";
import {
  groupSessionSchema,
  groupMeetingLinkSchema,
} from "../validation/groupSessionValidation.js";
import {
  listMyNotes,
  getMyNote,
  noteRecordingLink,
  playNoteVoice,
} from "../controllers/teacherNoteController.js";
import { decideNote } from "../controllers/decideNoteController.js";
import {
  getAvailability,
  setAvailability,
  listMyChildren,
  getMyChild,
  listMyBookings,
  listPastLessons,
  saveMeetingLink,
} from "../controllers/teacherController.js";
import {
  getMyProfile,
  saveMyProfile,
  getMySettings,
  saveMySettings,
} from "../controllers/teacherSettingsController.js";
import {
  listMyGroupSessions,
  listMyPastGroupSessions,
  createGroupSession,
  saveGroupMeetingLink,
  cancelGroupSession,
  teacherGroupRoom,
} from "../controllers/groupSessionController.js";
import {
  listParentReplies,
  listTeacherMessages,
  sendTeacherMessage,
  readTeacherMessages,
  playTeacherVoice,
} from "../controllers/messageController.js";
import { messageSchema, readMessagesSchema } from "../validation/messageValidation.js";
import { deleteMyPhoto, getMyPhoto, saveMyPhoto } from "../controllers/teacherPhotoController.js";
import { cancelMyBooking, cancelMyLesson } from "../controllers/lessonCancelController.js";
import { saveLessonTopic } from "../controllers/lessonTopicController.js";
import {
  deleteLessonNote,
  readNoteReply,
  saveGroupNote,
  saveLessonNote,
} from "../controllers/sessionNoteController.js";
import { submitGroup, submitLesson } from "../controllers/sessionSubmitController.js";
import { teacherRoom } from "../controllers/lessonRoomController.js";
import { acceptBooking, declineBooking } from "../controllers/bookingRequestController.js";
import {
  checkLessonForUpload,
  deleteLessonRecording,
  uploadLessonRecording,
} from "../controllers/sessionRecordingController.js";
import {
  checkGroupForUpload,
  deleteGroupRecording,
  uploadGroupRecording,
} from "../controllers/groupRecordingController.js";
import videoUpload from "../../../shared/middleware/videoUpload.js";

import {
  assignLevel,
  getLevelUp,
  confirmLevelUp,
} from "../../progress/controllers/levelUpController.js";
import {
  listMemorizedSurahs,
  saveMemorizedSurah,
} from "../../quran/controllers/memorizedSurahController.js";
import { listLessons } from "../../quran/controllers/quranLessonController.js";
import { getTeacherDashboard } from "../controllers/teacherDashboardController.js";

import { openProgress } from "../services/progressAccess.js";
import { progressAccessSchema } from "../../progress/validation/progressAccessValidation.js";
import audited, { ownAccount, param } from "../../../shared/middleware/audited.js";

const router = Router();
router.use(apiLimiter);

// Teachers only. A refused request is audited by authorize. Children are reached only through an
// active assignment (src/features/teaching/services/assignedChild.js, security gate 2).
router.use(authenticate, authorize("teacher"));

// The teacher's home: today's and this week's lessons, what waits for them and the tile numbers
router.get("/dashboard", getTeacherDashboard);

// The teacher's weekly hours (BE-08)
router.get("/availability", getAvailability);
router.put(
  "/availability",
  validate(availabilitySchema),
  audited("teacher.availability_updated", (req) => ({
    target: { type: "User", id: req.user._id },
  })),
  setAvailability,
);
// The children assigned to this teacher, with only the fields a teacher needs
router.get("/children", listMyChildren);
router.get("/children/:childId", getMyChild);
router.patch("/children/:childId/level", validate(assignLevelSchema), assignLevel);
// The surahs the child knows by heart, marked by their Quran teacher only
router.get("/children/:childId/memorized-surahs", listMemorizedSurahs);
router.put(
  "/children/:childId/memorized-surahs/:surah",
  validate(memorizedSurahSchema),
  saveMemorizedSurah,
);
// Quran level-up eligibility and teacher confirmation (BE-16)
router.post("/children/:childId/access", validate(progressAccessSchema), openProgress);
router.get("/children/:childId/level-up", getLevelUp);
// The child's last Quran lessons
router.get("/children/:childId/quran-lessons", listLessons);

router.post(
  "/children/:childId/level-up/confirm",
  validate(levelUpConfirmationSchema),
  confirmLevelUp,
);
// The teacher's weekly lessons, and the parents' requests waiting for an answer
router.get("/bookings", listMyBookings);
router.patch(
  "/bookings/:bookingId/accept",
  validate(acceptBookingSchema),
  audited("booking.accepted", param("Booking", "bookingId")),
  acceptBooking,
);
router.patch(
  "/bookings/:bookingId/decline",
  audited("booking.declined", param("Booking", "bookingId")),
  declineBooking,
);
// The Google Meet link of a lesson: the teacher saves it, and the room route gives it around the
// lesson's time only (BE-09, FE-08)
router.put(
  "/bookings/:bookingId/meeting-link",
  validate(meetingLinkSchema),
  audited("session.link_saved", param("Booking", "bookingId")),
  saveMeetingLink,
);
router.post("/bookings/:bookingId/room", teacherRoom);
// What the lesson of one date is about, shown to the family
router.put(
  "/bookings/:bookingId/lessons/:date/topic",
  validate(lessonTopicSchema),
  saveLessonTopic,
);
// What the teacher tells the parent about a lesson that is over: a draft until it is submitted
router.put("/bookings/:bookingId/lessons/:date/note", validate(sessionNoteSchema), saveLessonNote);
router.delete("/bookings/:bookingId/lessons/:date/note", deleteLessonNote);
// The video of a lesson that is over (multipart, the file in "video"), which only the parent can
// watch. Checked before the upload is read.
router.put(
  "/bookings/:bookingId/lessons/:date/recording",
  uploadLimiter,
  checkLessonForUpload,
  videoUpload,
  audited("session.recording_uploaded", param("Booking", "bookingId")),
  uploadLessonRecording,
);
router.delete(
  "/bookings/:bookingId/lessons/:date/recording",
  audited("session.recording_deleted", param("Booking", "bookingId")),
  deleteLessonRecording,
);
// The note and the video go to the parent, and cannot be changed after that
router.post(
  "/bookings/:bookingId/lessons/:date/submit",
  audited("session.submitted", param("Booking", "bookingId")),
  submitLesson,
);
// The teacher opened the parent's reply to a note, so it is no longer new on any device
router.patch("/session-notes/:noteId/read", readNoteReply);
// The teacher cancels a weekly lesson for good, or only the lesson of one date; the parent is told
router.patch("/bookings/:bookingId/cancel", cancelMyBooking);
router.patch("/bookings/:bookingId/lessons/:date/cancel", cancelMyLesson);
// The newest message of each parent, for the teacher's home
router.get("/messages", listParentReplies);
// Messages with the parent, as text or voice (multipart, the sound in "audio")
router.get("/children/:childId/messages", listTeacherMessages);
router.post(
  "/children/:childId/messages",
  messageLimiter,
  audioUpload,
  validate(messageSchema),
  audited("message.sent", param("Child", "childId")),
  sendTeacherMessage,
);
router.patch("/children/:childId/messages/read", validate(readMessagesSchema), readTeacherMessages);
router.get("/children/:childId/messages/:messageId/voice", playTeacherVoice);
// Group sessions: planned by the teacher, for children assigned to them (FE-08)
router.get("/group-sessions", listMyGroupSessions);
router.get("/group-sessions/past", listMyPastGroupSessions);
router.post(
  "/group-sessions",
  validate(groupSessionSchema),
  audited("group_session.created", (_req, body) => ({
    target: { type: "GroupSession", id: body.session.id },
  })),
  createGroupSession,
);
router.put(
  "/group-sessions/:sessionId/meeting-link",
  validate(groupMeetingLinkSchema),
  audited("session.link_saved", param("GroupSession", "sessionId")),
  saveGroupMeetingLink,
);
router.patch("/group-sessions/:sessionId/cancel", cancelGroupSession);
router.put(
  "/group-sessions/:sessionId/children/:childId/note",
  validate(sessionNoteSchema),
  saveGroupNote,
);
router.post("/group-sessions/:sessionId/room", teacherGroupRoom);
// The video of a group session that is over, for the parents of the children who were in it
router.put(
  "/group-sessions/:sessionId/recording",
  uploadLimiter,
  checkGroupForUpload,
  videoUpload,
  audited("session.recording_uploaded", param("GroupSession", "sessionId")),
  uploadGroupRecording,
);
router.delete(
  "/group-sessions/:sessionId/recording",
  audited("session.recording_deleted", param("GroupSession", "sessionId")),
  deleteGroupRecording,
);
router.post(
  "/group-sessions/:sessionId/submit",
  audited("session.submitted", param("GroupSession", "sessionId")),
  submitGroup,
);
// The teacher's past lessons, worked out from their weekly bookings (FE-08)
router.get("/lessons/past", listPastLessons);
// The teacher's own profile, as parents see it before booking (FE-08)
router.get("/profile", getMyProfile);
router.put(
  "/profile",
  validate(teacherProfileSchema),
  audited("teacher.profile_updated", ownAccount),
  saveMyProfile,
);
// Their picture (multipart, the file in "photo")
router.get("/profile/photo", getMyPhoto);
router.put(
  "/profile/photo",
  uploadLimiter,
  photoUpload,
  audited("teacher.profile_updated", (req) => ({
    target: { type: "User", id: req.user._id },
    meta: { field: "photo" },
  })),
  saveMyPhoto,
);
router.delete(
  "/profile/photo",
  audited("teacher.profile_updated", (req) => ({
    target: { type: "User", id: req.user._id },
    meta: { field: "photo" },
  })),
  deleteMyPhoto,
);
// The teacher's settings: their language; the time zone is shown only (FE-08)
router.get("/settings", getMySettings);
router.patch(
  "/settings",
  validate(teacherSettingsSchema),
  audited("account.updated", ownAccount),
  saveMySettings,
);
// Notes of the children's Quran sessions: read, decide, close (BE-10)
router.get("/notes", listMyNotes);
router.get("/notes/:noteId", getMyNote);
// JSON, or multipart with the teacher's voice for the parent in "audio"
router.post(
  "/notes/:noteId/decision",
  voiceLimiter,
  audioUpload,
  validate(noteDecisionSchema),
  decideNote,
);
router.get("/notes/:noteId/voice", playNoteVoice);
// A short-lived link to the note's recording, when TEACHER_RECORDING_ACCESS is on (FR-QUR-006)
router.post("/notes/:noteId/recording-link", noteRecordingLink);
// The Quran content of an ayah is wrong (Flag content on the recitation review)
router.post("/quran-reports", validate(quranReportSchema), reportQuranAyah);

// Anything else, such as harassment, a rude parent or a technical problem: to the Platform Admin only
router.post("/reports", validate(teacherReportSchema), submitReport);

export default router;
