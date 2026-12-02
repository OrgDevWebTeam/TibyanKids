import { Router } from "express";
import validate from "../middlewares/validate.js";
import {
  registerSchema,
  loginSchema,
  verifyEmailCodeSchema,
  changeEmailSchema,
} from "../validations/authValidation.js";
import {
  registerParent,
  login,
  verifyEmailCode,
  resendVerification,
  changeEmail,
} from "../controllers/authController.js";
import authenticate from "../middlewares/authenticate.js";
import { authLimiter, loginLimiter, emailChangeLimiter } from "../middlewares/rateLimiter.js";

const router = Router();

router.post("/register", authLimiter, validate(registerSchema), registerParent);
router.post("/login", loginLimiter, validate(loginSchema), login);
router.post(
  "/verify-email-code",
  authLimiter,
  authenticate,
  validate(verifyEmailCodeSchema),
  verifyEmailCode,
);
router.post("/resend-verification", authLimiter, authenticate, resendVerification);
router.patch(
  "/email",
  authLimiter,
  authenticate,
  emailChangeLimiter,
  validate(changeEmailSchema),
  changeEmail,
);

export default router;
