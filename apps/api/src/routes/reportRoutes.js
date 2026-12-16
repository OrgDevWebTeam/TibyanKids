import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import authorize from "../middlewares/authorize.js";
import loadFamily from "../middlewares/loadFamily.js";
import validate from "../middlewares/validate.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";
import { parentReportSchema } from "../validations/reportValidation.js";
import { submitParentReport } from "../controllers/contentReportController.js";

const router = Router();
router.post(
  "/",
  apiLimiter,
  authenticate,
  authorize("parent"),
  loadFamily,
  validate(parentReportSchema),
  submitParentReport,
);

export default router;
