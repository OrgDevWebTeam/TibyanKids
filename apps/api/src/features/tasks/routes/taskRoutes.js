import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import loadFamily from "../../../shared/middleware/loadFamily.js";
import validate from "../../../shared/middleware/validate.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import {
  listFamilyTasks,
  observeTaskById,
  reflectTaskById,
  addTaskNoteById,
} from "../controllers/taskController.js";
import {
  observeTaskSchema,
  reflectTaskSchema,
  additionalNoteSchema,
} from "../validation/taskValidation.js";

// Family tasks as the CRS lists them (API-005).
const router = Router();

router.use(apiLimiter);
router.use(authenticate, authorize("parent"), loadFamily);

router.get("/", listFamilyTasks);

router.post("/:assignmentId/observe", validate(observeTaskSchema), observeTaskById);

router.patch("/:assignmentId/observation", validate(additionalNoteSchema), addTaskNoteById);

router.post("/:assignmentId/reflect", validate(reflectTaskSchema), reflectTaskById);

export default router;
