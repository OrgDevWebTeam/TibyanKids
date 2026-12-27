import rateLimit from "express-rate-limit";
import { settings } from "../settings/platformSettings.js";

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => settings.apiRateLimit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many requests, please try again later" },
});

// Register, verify and resend (SEC-008): every request counts, per IP
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => settings.authRateLimit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many requests, please try again later" },
});

// Login: only failed attempts count, so correct logins from a shared network do not block others
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => settings.authRateLimit,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many failed logins, please try again later" },
});

// Recitation uploads (SEC-008). Each one is up to 5 MB held in memory and starts an AI analysis of
// up to 20 seconds, so it gets a limit of its own on top of the general one. It is counted per
// signed-in account and not per IP: a family on a shared network does not slow another family
// down, and one account cannot spread its uploads over many addresses. Use it after authenticate.
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => settings.uploadRateLimit,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many recordings, please try again later" },
});

// The same limit for a request that may carry a voice: one without a file is not counted
export const voiceLimiter = (req, res, next) =>
  req.is("multipart/form-data") ? uploadLimiter(req, res, next) : next();

// Translations a content admin asks for: each one keeps the translation service busy for seconds
export const translateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many translations, please try again later" },
});

// Changing the email, before or after it is verified. Each change sends an email, so one account cannot use
// it to send codes to many addresses. Counted per account, so use it after authenticate.
export const emailChangeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many email changes, please try again later" },
});

// Tests of product news a platform admin sends to themselves: per account
export const testEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many test emails, please try again later" },
});

// Whatever can start a payment, or a visit to PayPal: per account
export const billingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many requests, please try again later" },
});

// Messages between a parent and a teacher: per account, so nobody can flood the other side. A voice
// is up to 5 MB, like a recitation.
export const messageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many messages, please try again later" },
});
