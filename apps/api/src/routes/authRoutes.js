import { Router } from "express";
import { withSettings } from "../config/platformSettings.js";
import validate from "../middlewares/validate.js";
import {
  registerSchema,
  loginSchema,
  verifyEmailCodeSchema,
  changeEmailSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  childLoginSchema,
} from "../validations/authValidation.js";
import {
  registerParent,
  login,
  verifyEmailCode,
  resendVerification,
  changeEmail,
  changePassword,
} from "../controllers/authController.js";
import { forgotPassword, resetPassword } from "../controllers/passwordResetController.js";
import { childLogin } from "../controllers/childLoginController.js";
import {
  googleLogin,
  googleRegister,
  readGoogleAccount,
} from "../controllers/googleAuthController.js";
import { googleLoginSchema, googleRegisterSchema } from "../validations/googleValidation.js";
import authenticate, { authenticateUnverified } from "../middlewares/authenticate.js";
import { authLimiter, loginLimiter, emailChangeLimiter } from "../middlewares/rateLimiter.js";

const router = Router();

router.post("/register", authLimiter, validate(registerSchema), withSettings, registerParent);
router.post("/login", loginLimiter, validate(loginSchema), login);
router.post(
  "/verify-email-code",
  authLimiter,
  authenticateUnverified,
  validate(verifyEmailCodeSchema),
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
