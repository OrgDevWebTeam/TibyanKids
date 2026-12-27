import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import loadFamily from "../../../shared/middleware/loadFamily.js";
import validate from "../../../shared/middleware/validate.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import {
  getStoryTask,
  publishStoryTask,
  saveStoryTask,
  submitStoryForReview,
} from "../controllers/storyController.js";
import { savePackageSchema } from "../validation/storyValidation.js";

// Story task packages (FR-STORY-001, API-006): /stories/:id/task
const router = Router();
router.use(apiLimiter);
router.use(authenticate);

const contentAdmins = authorize("content_admin", "platform_admin");
const readers = authorize("parent", "child", "content_admin", "reviewer", "platform_admin");

// Only a parent and their child have a family to load. The content team reads the package without one.
const familyForParents = (req, res, next) =>
  ["parent", "child"].includes(req.user.role) ? loadFamily(req, res, next) : next();

router.get("/:id/task", readers, familyForParents, getStoryTask);
router.put("/:id/task", contentAdmins, validate(savePackageSchema), saveStoryTask);
router.patch("/:id/task/publish", contentAdmins, publishStoryTask);
// Building a Story's "Send to review": the story with its missions
router.patch("/:id/submit-review", contentAdmins, submitStoryForReview);

export default router;
