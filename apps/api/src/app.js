import { settings, withSettings } from "./shared/settings/platformSettings.js";
import { getPublicSettings } from "./features/admin/controllers/platformSettingsController.js";
import { apiLimiter } from "./shared/middleware/rateLimiter.js";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import config from "./shared/settings/env.js";
import authRoutes from "./features/accounts/routes/authRoutes.js";
import childrenRoutes from "./features/children/routes/childrenRoutes.js";
import taskRoutes from "./features/tasks/routes/taskRoutes.js";
import AppError from "./shared/AppError.js";
import consentRoutes from "./features/accounts/routes/consentRoutes.js";
import curriculumRoutes from "./features/progress/routes/curriculumRoutes.js";
import reportRoutes from "./features/content/routes/reportRoutes.js";
import contentRoutes from "./features/content/routes/contentRoutes.js";
import adminRoutes from "./features/admin/routes/adminRoutes.js";
import storyRoutes from "./features/tasks/routes/storyRoutes.js";
import recordingRoutes from "./features/quran/routes/recordingRoutes.js";
import sessionVideoRoutes from "./features/teaching/routes/sessionVideoRoutes.js";
import quranRoutes from "./features/quran/routes/quranRoutes.js";
import arabicRoutes from "./features/arabic/routes/arabicRoutes.js";
import notificationRoutes from "./features/accounts/routes/notificationRoutes.js";
import teacherRoutes from "./features/teaching/routes/teacherRoutes.js";
import familyRoutes from "./features/accounts/routes/familyRoutes.js";
import contentAdminRoutes from "./features/content/routes/contentAdminRoutes.js";
import reviewerRoutes from "./features/content/routes/reviewerRoutes.js";
import productNewsRoutes from "./features/admin/routes/productNewsRoutes.js";
import placementItemRoutes from "./features/placement/routes/placementItemRoutes.js";
import paypalWebhookRoutes from "./features/billing/routes/paypalWebhookRoutes.js";
import { FROM_SERVER, usePayments } from "./features/billing/services/paymentAccount.js";
import { withPlans } from "./features/billing/services/planSettings.js";
import { getPublicPlans } from "./features/billing/controllers/subscriptionController.js";
import { createAiClient } from "./shared/clients/aiClient.js";
import { createVoiceClient } from "./shared/clients/voiceClient.js";
import { createTranslateClient } from "./shared/clients/translateClient.js";
import { createGoogleVerifier, GoogleOffError } from "./shared/security/googleToken.js";
import noStore from "./shared/middleware/noStore.js";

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

// Checks Google's sign-in tokens, for the client id in Settings. Tests replace it.
let google = {};
app.locals.verifyGoogleToken = async (token) => {
  const clientId = settings.googleClientId;
  if (!clientId) throw new GoogleOffError();
  // Kept while the client id is the same: it remembers Google's keys
  if (google.clientId !== clientId)
    google = { clientId, verify: createGoogleVerifier({ clientId }) };
  return google.verify(token);
};

// Payments: paypalClient is null when they are off. Tests replace it with a fake.
usePayments(app.locals, FROM_SERVER);

// security
app.use(helmet());
// The address in Settings, and the server's own: with a wrong one saved, Settings still opens there
app.use(
  cors({
    origin: (origin, done) =>
      done(null, origin === settings.siteAddress ? origin : config.clientOrigin),
  }),
);
app.use("/api", noStore);
// PayPal's own messages, read as they arrive: their signature covers the exact text
app.use("/api/v1/webhooks/paypal", paypalWebhookRoutes);
// The teacher's whole profile can pass 10 KB in Arabic (2 bytes a letter: about 31 KB when
// every field is full, more with emoji); only this route gets more
app.use("/api/v1/teacher/profile", express.json({ limit: "48kb" }));
// Every plan with all its lines in both languages, product news, and the confirmation of both
app.use(
  ["/api/v1/admin/plans", "/api/v1/admin/emails", "/api/v1/admin/reauthentication"],
  express.json({ limit: "100kb" }),
);
app.use(express.json({ limit: "10kb" }));

app.get("/api/v1/health", (req, res) => {
  res.json({ status: "ok" });
});

// Routes
app.get("/api/v1/platform", apiLimiter, withSettings, getPublicSettings);
app.get("/api/v1/plans", apiLimiter, withPlans, getPublicPlans);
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
app.use("/api/v1/reviewer", reviewerRoutes);
app.use("/api/v1/placement-items", placementItemRoutes);
app.use("/api/v1/product-news", productNewsRoutes);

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
