// The reviewer's own Settings (Mohammad, 2026-12-26; docs/contracts/content-admin-profile.md): the
// name, the site language and a new email, with the content admin's handlers. The password is
// changed at /auth/password, as for every account, and the theme stays in the browser.
import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import validate from "../../../shared/middleware/validate.js";
import confirmPassword from "../../../shared/middleware/confirmPassword.js";
import {
  apiLimiter,
  emailChangeLimiter,
  loginLimiter,
} from "../../../shared/middleware/rateLimiter.js";
import {
  emailChangeCodeSchema,
  emailWithPassword,
} from "../../accounts/validation/familyValidation.js";
import { contentAdminAccountSchema } from "../validation/contentAdminValidation.js";
import {
  confirmEmailChange,
  resendEmailChange,
  startEmailChange,
} from "../../accounts/controllers/emailChangeController.js";
import { getMyAccount, saveMyAccount } from "../controllers/contentAdminSettingsController.js";
import audited, { ownAccount } from "../../../shared/middleware/audited.js";

const router = Router();
router.use(apiLimiter);
router.use(authenticate, authorize("reviewer"));

router.get("/me", getMyAccount);
router.patch(
  "/me",
  validate(contentAdminAccountSchema),
  audited("account.updated", ownAccount),
  saveMyAccount,
);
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
