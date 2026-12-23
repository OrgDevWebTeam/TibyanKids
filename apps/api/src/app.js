import { withSettings } from "./config/platformSettings.js";
import { getPublicSettings } from "./controllers/platformSettingsController.js";
import { apiLimiter } from "./middlewares/rateLimiter.js";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import config from "./config/env.js";
import authRoutes from "./routes/authRoutes.js";
import childrenRoutes from "./routes/childrenRoutes.js";
import taskRoutes from "./routes/taskRoutes.js";
import AppError from "./utils/AppError.js";
import consentRoutes from "./routes/consentRoutes.js";
import curriculumRoutes from "./routes/curriculumRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import contentRoutes from "./routes/contentRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import storyRoutes from "./routes/storyRoutes.js";
import recordingRoutes from "./routes/recordingRoutes.js";
import sessionVideoRoutes from "./routes/sessionVideoRoutes.js";
import quranRoutes from "./routes/quranRoutes.js";
import arabicRoutes from "./routes/arabicRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import teacherRoutes from "./routes/teacherRoutes.js";
import familyRoutes from "./routes/familyRoutes.js";
import contentAdminRoutes from "./routes/contentAdminRoutes.js";
import paypalWebhookRoutes from "./routes/paypalWebhookRoutes.js";
import { paypalClientFrom } from "./billing/paypalClient.js";
import { createAiClient } from "./ai/aiClient.js";
import { createVoiceClient } from "./voice/voiceClient.js";
import { createTranslateClient } from "./translate/translateClient.js";
import { createGoogleVerifier } from "./utils/googleToken.js";
import noStore from "./middlewares/noStore.js";

const app = express();

// How many proxies are in front of the API (TRUST_PROXY, 0 = none). It decides which address
// the rate limits see: with a load balancer in front and this left at 0, every client would
// share the balancer's address.
app.set("trust proxy", config.trustProxy);

// The internal AI service. Tests replace it with a fake (app.locals.aiClient = ...)
app.locals.aiClient = createAiClient({
  baseUrl: config.aiServiceUrl,
  timeoutMs: config.aiTimeoutMs,
});
// The internal voice service, for the children's name clips. Off without its address, and without
// the photo key, because the clips are kept only encrypted. Tests replace it with a fake.
app.locals.voiceClient =
  config.voiceServiceUrl && config.photoEncryptionKey
    ? createVoiceClient({ baseUrl: config.voiceServiceUrl, timeoutMs: config.voiceTimeoutMs })
    : null;

// The same service, for the takes of the content admin's Arabic words and sentences: these need no
// encryption, so only its address. Tests replace it with a fake.
app.locals.takeClient = config.voiceServiceUrl
  ? createVoiceClient({ baseUrl: config.voiceServiceUrl, timeoutMs: config.voiceTimeoutMs })
  : null;

// The internal translation service, for what the content admins write. Off without its address: the
// form then asks for both languages. Tests replace it with a fake.
app.locals.translateClient = config.translateServiceUrl
  ? createTranslateClient({
      baseUrl: config.translateServiceUrl,
      timeoutMs: config.translateTimeoutMs,
    })
  : null;

// Checks Google's sign-in tokens. Off without our client id. Tests replace it.
app.locals.verifyGoogleToken = config.googleClientId
  ? createGoogleVerifier({ clientId: config.googleClientId })
  : null;

// Payments. null when they are off. Tests replace it with a fake.
app.locals.paypalClient = paypalClientFrom({
  mode: config.paypalMode,
  clientId: config.paypalClientId,
  clientSecret: config.paypalClientSecret,
  webhookId: config.paypalWebhookId,
});
// Whether a parent can pay with a card, and the public id PayPal's card fields need (none in the mock)
app.locals.cardPayments =
  config.paypalMode === "mock"
    ? { clientId: null }
    : config.paypalMode !== "off" && config.paypalCards
      ? { clientId: config.paypalClientId }
      : null;

// security
app.use(helmet());
app.use(cors({ origin: config.clientOrigin }));
app.use("/api", noStore);
// PayPal's own messages, read as they arrive: their signature covers the exact text
app.use("/api/v1/webhooks/paypal", paypalWebhookRoutes);
// The teacher's whole profile can pass 10 KB in Arabic (2 bytes a letter: about 31 KB when
// every field is full, more with emoji); only this route gets more
app.use("/api/v1/teacher/profile", express.json({ limit: "48kb" }));
app.use(express.json({ limit: "10kb" }));

app.get("/api/v1/health", (req, res) => {
  res.json({ status: "ok" });
});

// Routes
app.get("/api/v1/platform", apiLimiter, withSettings, getPublicSettings);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/children", childrenRoutes);
app.use("/api/v1/tasks", taskRoutes);
app.use("/api/v1/consents", consentRoutes);
app.use("/api/v1/curriculum", curriculumRoutes);
app.use("/api/v1/content", contentRoutes);
app.use("/api/v1/reports", reportRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/stories", storyRoutes);
app.use("/api/v1/recordings", recordingRoutes);
app.use("/api/v1/session-videos", sessionVideoRoutes);
app.use("/api/v1/quran", quranRoutes);
app.use("/api/v1/arabic", arabicRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/teacher", teacherRoutes);
app.use("/api/v1/families", familyRoutes);
app.use("/api/v1/content-admin", contentAdminRoutes);

app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

// Error Handler
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      status: err.statusCode < 500 ? "fail" : "error",
      ...(err.code ? { error: err.code } : {}),
      message: err.message,
    });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ status: "fail", message: "Invalid JSON" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ status: "fail", message: "Request body is too large" });
  }
  if (err.name === "ZodError") {
    return res.status(400).json({
      status: "fail",
      message: "Invalid input",
      errors: err.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  if (err.name === "ValidationError") {
    return res.status(400).json({ status: "fail", message: err.message });
  }
  if (err.name === "CastError") {
    return res.status(400).json({ status: "fail", message: "Invalid id or value" });
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern ?? {})[0] ?? "value";
    return res.status(409).json({ status: "fail", message: `${field} already exists` });
  }

  // Only the stack (name, message, code locations): the whole error object can carry values from
  // the request or the database, such as a child's data (SEC-003, gate 11)
  console.error("Unhandled error:", err?.stack ?? String(err));
  res.status(500).json({ status: "error", message: "Server error" });
});

export default app;
