import { Router } from "express";
import { withSettings } from "../../../shared/settings/platformSettings.js";
import validate from "../../../shared/middleware/validate.js";
import {
  registerSchema,
  loginSchema,
  loginCodeSchema,
  loginResendSchema,
  verifyEmailCodeSchema,
  changeEmailSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  childLoginSchema,
} from "../validation/authValidation.js";
import { registerParent, login, changePassword } from "../controllers/authController.js";
import {
  verifyEmailCode,
  resendVerification,
  changeEmail,
} from "../controllers/emailVerificationController.js";
import { forgotPassword, resetPassword } from "../controllers/passwordResetController.js";
import {
  resendLoginCode,
  verifyLoginCode,
} from "../../admin/controllers/adminTwoStepController.js";
import { childLogin } from "../../children/controllers/childLoginController.js";
import {
  googleLogin,
  googleRegister,
  readGoogleAccount,
} from "../controllers/googleAuthController.js";
import { googleLoginSchema, googleRegisterSchema } from "../validation/googleValidation.js";
import authenticate, { authenticateUnverified } from "../../../shared/middleware/authenticate.js";
import {
  authLimiter,
  loginLimiter,
  emailChangeLimiter,
} from "../../../shared/middleware/rateLimiter.js";
import audited from "../../../shared/middleware/audited.js";

const router = Router();

router.post("/register", authLimiter, validate(registerSchema), withSettings, registerParent);
router.post("/login", loginLimiter, validate(loginSchema), withSettings, login);
// The second step of an admin. Every wrong code counts, and so does every code that is sent
router.post(
  "/login/verify",
  loginLimiter,
  validate(loginCodeSchema),
  withSettings,
  verifyLoginCode,
);
router.post(
  "/login/resend",
  authLimiter,
  validate(loginResendSchema),
  withSettings,
  resendLoginCode,
);
router.post(
  "/verify-email-code",
  authLimiter,
  authenticateUnverified,
  validate(verifyEmailCodeSchema),
  audited("account.email_verified", (req) => ({ target: { type: "User", id: req.user._id } })),
  verifyEmailCode,
);
router.post("/resend-verification", authLimiter, authenticateUnverified, resendVerification);
router.patch(
  "/email",
  authLimiter,
  authenticateUnverified,
  emailChangeLimiter,
  validate(changeEmailSchema),
  changeEmail,
);
// loginLimiter counts the wrong passwords, so an open session cannot be used to guess the password
router.patch(
  "/password",
  loginLimiter,
  authenticate,
  validate(changePasswordSchema),
  changePassword,
);
// A forgotten password, without a login. authLimiter counts every request, right or wrong.
router.post("/forgot-password", authLimiter, validate(forgotPasswordSchema), forgotPassword);
router.post("/reset-password", authLimiter, validate(resetPasswordSchema), resetPassword);
// A child's own device, with the code from the parent's QR
router.post("/child-login", loginLimiter, validate(childLoginSchema), childLogin);
// With a Google account, next to the email and password
router.post("/google", loginLimiter, validate(googleLoginSchema), readGoogleAccount, googleLogin);
router.post(
  "/google/register",
  authLimiter,
  validate(googleRegisterSchema),
  readGoogleAccount,
  withSettings,
  googleRegister,
);

export default router;
