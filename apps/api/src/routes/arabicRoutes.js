import { Router } from "express";
import { apiLimiter } from "../middlewares/rateLimiter.js";
import { playLetterAudio } from "../controllers/arabicController.js";

// The Arabic planet's recordings. No sign-in: an <audio> element cannot send one (see the controller)
const router = Router();
router.use(apiLimiter);
router.get("/letters/:code/:kind", playLetterAudio);

export default router;
