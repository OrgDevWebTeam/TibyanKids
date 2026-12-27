import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import loadFamily from "../../../shared/middleware/loadFamily.js";
import validate from "../../../shared/middleware/validate.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import { parentReportSchema } from "../validation/reportValidation.js";
import { submitReport } from "../controllers/contentReportController.js";

const router = Router();
router.post(
  "/",
  apiLimiter,
  authenticate,
  authorize("parent"),
  loadFamily,
  validate(parentReportSchema),
  submitReport,
);

export default router;
