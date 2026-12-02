import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import authorize from "../middlewares/authorize.js";
import validate from "../middlewares/validate.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";
import { availabilitySchema, noteDecisionSchema } from "../validations/teacherValidation.js";
import {
  listMyNotes,
  getMyNote,
  decideNote,
  noteRecordingLink,
} from "../controllers/teacherNoteController.js";
import {
  getAvailability,
  setAvailability,
  listMyChildren,
  getMyChild,
  listMyBookings,
} from "../controllers/teacherController.js";
import { teacherRoom } from "../controllers/lessonRoomController.js";

const router = Router();
router.use(apiLimiter);

// Teachers only. A refused request is audited by authorize. Children are reached only through an
// active assignment (src/teaching/assignedChild.js, security gate 2).
router.use(authenticate, authorize("teacher"));

// The teacher's weekly hours (BE-08)
router.get("/availability", getAvailability);
router.put("/availability", validate(availabilitySchema), setAvailability);
// The children assigned to this teacher, with only the fields a teacher needs
router.get("/children", listMyChildren);
router.get("/children/:childId", getMyChild);
// The teacher's weekly lessons
router.get("/bookings", listMyBookings);
// The video room of a lesson, around its time only (BE-09)
router.post("/bookings/:bookingId/room", teacherRoom);
// Notes of the children's Quran sessions: read, decide, close (BE-10)
router.get("/notes", listMyNotes);
router.get("/notes/:noteId", getMyNote);
router.post("/notes/:noteId/decision", validate(noteDecisionSchema), decideNote);
// A short-lived link to the note's recording, when TEACHER_RECORDING_ACCESS is on (FR-QUR-006)
router.post("/notes/:noteId/recording-link", noteRecordingLink);

export default router;
