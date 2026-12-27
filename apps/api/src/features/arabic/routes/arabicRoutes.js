import { Router } from "express";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import { playLetterAudio } from "../controllers/arabicTodayController.js";
import { playApprovedVoice } from "../controllers/arabicVoiceController.js";

// The Arabic planet's recordings. No sign-in: an <audio> element cannot send one (see the controller)
const router = Router();
router.use(apiLimiter);
router.get("/letters/:code/:kind", playLetterAudio);
router.get("/voice/:code", playApprovedVoice);

export default router;
