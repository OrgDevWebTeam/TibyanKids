import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import authorize from "../middlewares/authorize.js";
import loadFamily from "../middlewares/loadFamily.js";
import validate from "../middlewares/validate.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";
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
} from "../validations/taskValidation.js";

// Family tasks as the CRS lists them (API-005).
const router = Router();

router.use(apiLimiter);
router.use(authenticate, authorize("parent"), loadFamily);

router.get("/", listFamilyTasks);

router.post("/:assignmentId/observe", validate(observeTaskSchema), observeTaskById);

router.patch("/:assignmentId/observation", validate(additionalNoteSchema), addTaskNoteById);

router.post("/:assignmentId/reflect", validate(reflectTaskSchema), reflectTaskById);

export default router;
