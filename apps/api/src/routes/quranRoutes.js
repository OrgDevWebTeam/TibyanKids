import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";
import { listAyat, getAyah, playReferenceAudio } from "../controllers/quranController.js";

const router = Router();
router.use(apiLimiter);

// Before authenticate: an <audio> element cannot send a sign-in (see the controller)
router.get("/ayat/:surah/:ayah/audio", playReferenceAudio);

router.use(authenticate);
router.get("/ayat", listAyat);
router.get("/ayat/:surah/:ayah", getAyah);

export default router;
