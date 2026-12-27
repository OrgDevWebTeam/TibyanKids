import { Router } from "express";
import { playSessionRecording } from "../controllers/sessionRecordingController.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";

const router = Router();
router.use(apiLimiter);

// No authenticate here: a video player cannot send the login token, so the link carries its own
router.get("/", playSessionRecording);

export default router;
