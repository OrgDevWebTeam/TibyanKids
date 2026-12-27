import { Router } from "express";
import { playRecording } from "../controllers/recordingController.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";

const router = Router();
router.use(apiLimiter);

// No authenticate here: a player cannot send the login token, so the link carries its own
router.get("/", playRecording);

export default router;
