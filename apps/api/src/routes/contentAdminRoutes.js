import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import authorize from "../middlewares/authorize.js";
import validate from "../middlewares/validate.js";
import confirmPassword from "../middlewares/confirmPassword.js";
import { apiLimiter, emailChangeLimiter, loginLimiter } from "../middlewares/rateLimiter.js";
import { emailChangeCodeSchema, emailWithPassword } from "../validations/familyValidation.js";
import {
  contentAdminAccountSchema,
  contentAdminNotificationsSchema,
} from "../validations/contentAdminValidation.js";
import {
  confirmEmailChange,
  resendEmailChange,
  startEmailChange,
} from "../controllers/emailChangeController.js";
import {
  getMyAccount,
  saveMyAccount,
  saveMyNotifications,
} from "../controllers/contentAdminSettingsController.js";
import audited, { ownAccount, ownSwitches } from "../middlewares/audited.js";

const router = Router();
router.use(apiLimiter);

// The content admin's own Admin profile (docs/contracts/content-admin-profile.md). "me" is always
// the signed-in account: no route takes a user id.
router.use(authenticate, authorize("content_admin"));

router.get("/me", getMyAccount);
router.patch(
  "/me",
  validate(contentAdminAccountSchema),
  audited("account.updated", ownAccount),
  saveMyAccount,
);
router.patch(
  "/me/notifications",
  validate(contentAdminNotificationsSchema),
  audited("account.notifications_updated", ownSwitches),
  saveMyNotifications,
);

// A new email, as the parent's: it changes only once the code sent to the new address is typed.
// The password is asked first; loginLimiter counts wrong passwords and codes.
router.post(
  "/me/email",
  loginLimiter,
  validate(emailWithPassword),
  confirmPassword,
  emailChangeLimiter,
  startEmailChange,
);
router.post("/me/email/resend", emailChangeLimiter, resendEmailChange);
router.post("/me/email/confirm", loginLimiter, validate(emailChangeCodeSchema), confirmEmailChange);

export default router;
