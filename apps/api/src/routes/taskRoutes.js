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
} from "../controllers/taskController.js";
import { observeTaskSchema, reflectTaskSchema } from "../validations/taskValidation.js";

// Family tasks as the CRS lists them (API-005). The same actions are also available under the
// child: /children/:id/tasks (see childrenRoutes.js).
const router = Router();
router.use(apiLimiter);

router.use(authenticate, authorize("parent"), loadFamily);

// ?childId=... is required: whose tasks
router.get("/", listFamilyTasks);
router.post("/:assignmentId/observe", validate(observeTaskSchema), observeTaskById);
router.post("/:assignmentId/reflect", validate(reflectTaskSchema), reflectTaskById);

export default router;
