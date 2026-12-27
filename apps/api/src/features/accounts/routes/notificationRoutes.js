import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import validate from "../../../shared/middleware/validate.js";
import { readAllSchema } from "../validation/notificationValidation.js";
import {
  listNotifications,
  readAllNotifications,
  readNotification,
} from "../controllers/notificationController.js";

const router = Router();
router.use(apiLimiter);
// Any signed-in user, and only their own notifications (the controller filters by user)
router.use(authenticate);

router.get("/", listNotifications);
router.patch("/read", validate(readAllSchema), readAllNotifications);
router.patch("/:id/read", readNotification);

export default router;
