import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import loadFamily from "../../../shared/middleware/loadFamily.js";
import validate from "../../../shared/middleware/validate.js";
import { createConsentSchema } from "../validation/consentValidation.js";
import { createConsent, listConsents, getConsentStatus } from "../controllers/consentController.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";

const router = Router();
router.use(apiLimiter);

router.use(authenticate, authorize("parent"), loadFamily);

router.post("/", validate(createConsentSchema), createConsent);
router.get("/:childId", listConsents);
router.get("/:childId/status", getConsentStatus);

export default router;
