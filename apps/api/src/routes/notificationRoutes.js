import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";
import validate from "../middlewares/validate.js";
import { readAllSchema } from "../validations/notificationValidation.js";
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
