import { z } from "zod";
import { databaseUrlProblem } from "./envRules.js";
import path from "node:path";
import { audioSettingProblems, withAudioDecision } from "./audioRules.js";
import { mailSettingProblems } from "./mailRules.js";
import { photoSettingProblems } from "./photoRules.js";
import { paypalSettingProblems } from "./paypalRules.js";
import { isTimeZone } from "../summaries/days.js";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "staging", "production"]),
    PORT: z.coerce.number().int().positive().default(5000),
    DATABASE: z
      .string()
      .min(1)
      .refine((v) => v.includes("<PASSWORD>"), {
        message: "must contain the <PASSWORD> placeholder",
      }),
    DATABASE_PASSWORD: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    JWT_EXPIRES_IN: z.string().default("7d"),
    // How long a child stays signed in on their own device after scanning the QR
    CHILD_SESSION_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
    CLIENT_ORIGIN: z.string().url().default("http://localhost:5173"),
    // Email with Resend (BE-20): the API key, a secret, and the address emails are sent from
    RESEND_API_KEY: z.string().startsWith("re_", "must start with re_").optional(),
    MAIL_FROM: z.email("must be an email address").optional(),
    // Our client id at Google, for "Continue with Google". Public. Unset: Google sign-in is off.
    GOOGLE_CLIENT_ID: z
      .string()
      .endsWith(".apps.googleusercontent.com", "must end with .apps.googleusercontent.com")
      .optional(),
    // The internal AI service (services/ai). Never exposed to browsers.
    AI_SERVICE_URL: z.string().url().default("http://127.0.0.1:8000"),
    // After this the ayah is marked uncertain and the session goes on (NFR-PERF: 20 s at most)
    AI_TIMEOUT_MS: z.coerce.number().int().positive().max(20000).default(20000),
    // The internal voice service (services/voice) that says each child's welcome with their name.
    // Unset: no name clips, and the pet welcomes the child without the name.
    VOICE_SERVICE_URL: z.string().url().optional(),
    // A clip is made in the background, so it may take long (a busy GPU, a model still loading)
    VOICE_TIMEOUT_MS: z.coerce.number().int().positive().max(600000).default(120000),
    // The internal translation service (services/translate): it writes the other language of what a
    // content admin writes. Unset: the form asks for both languages.
    TRANSLATE_SERVICE_URL: z.string().url().optional(),
    TRANSLATE_TIMEOUT_MS: z.coerce.number().int().positive().max(300000).default(90000),
    // All other requests per IP per 15 minutes (SEC-008)
    API_RATE_LIMIT: z.coerce.number().int().positive().default(2000),
    AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(20),
    // Recitation uploads per signed-in account per 15 minutes (SEC-008)
    UPLOAD_RATE_LIMIT: z.coerce.number().int().positive().default(60),
    // How long curriculum and published content are kept in memory. 0 turns the cache off.
    CACHE_TTL_SECONDS: z.coerce.number().int().min(0).max(3600).default(60),
    // The folder for children's profile pictures. Never serve it directly.
    UPLOAD_DIR: z.string().min(1).default("uploads"),
    // Where the pictures are kept: the folder UPLOAD_DIR on this server, or a bucket of their own
    PHOTO_STORE: z.enum(["local", "s3"]).default("local"),
    CONTENT_MEDIA_DIR: z.string().min(1).default("private-content"),
    CONTENT_MEDIA_STORE: z.enum(["local", "s3"]).default("local"),
    CONTENT_MEDIA_S3_BUCKET: z.string().min(1).optional(),
    CONTENT_MEDIA_S3_REGION: z.string().min(1).optional(),
    CONTENT_MEDIA_S3_ENDPOINT: z.string().url().optional(),
    // ffmpeg, to turn AVI and MKV planet videos into MP4. Without it those two are refused.
    FFMPEG_PATH: z.string().min(1).optional(),
    PHOTO_S3_BUCKET: z.string().min(1).optional(),
    PHOTO_S3_REGION: z.string().min(1).optional(),
    PHOTO_S3_ENDPOINT: z.string().url().optional(),
    // 32 bytes written as 64 hex characters. Encrypts the pictures (SEC-003).
    PHOTO_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-f]{64}$/i, "must be 64 hex characters")
      .optional(),
    // How many days a recording is kept (SEC-006). 0 = recordings are not stored at all. Unset: 14
    // with AUDIO_ENCRYPTION_KEY, 0 without it (withAudioDecision).
    AUDIO_RETENTION_DAYS: z.coerce.number().int().min(0).max(365).optional(),
    // The folder for encrypted recordings. Never serve it directly.
    AUDIO_DIR: z.string().min(1).default("private-audio"),
    // 32 bytes written as 64 hex characters. Encrypts the recordings (SEC-003).
    AUDIO_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-f]{64}$/i, "must be 64 hex characters")
      .optional(),
    // Signs the short-lived links to a recording
    AUDIO_TOKEN_SECRET: z.string().min(32).optional(),
    // How long a link to a recording works
    AUDIO_LINK_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
    // Where the encrypted recordings are kept: the folder AUDIO_DIR on this server, or a bucket
    AUDIO_STORE: z.enum(["local", "s3"]).default("local"),
    // The bucket and its region. The access keys are read by the AWS SDK itself (AWS_ACCESS_KEY_ID).
    AUDIO_S3_BUCKET: z.string().min(1).optional(),
    AUDIO_S3_REGION: z.string().min(1).optional(),
    // Only for a provider other than AWS, or an S3 server on this computer
    AUDIO_S3_ENDPOINT: z.string().url().optional(),
    // Session recordings: the video a teacher uploads after a one-to-one session, which only the
    // child's parent can watch. 32 bytes written as 64 hex characters; unset, nothing is uploaded.
    SESSION_VIDEO_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-f]{64}$/i, "must be 64 hex characters")
      .optional(),
    // The folder for the encrypted videos on this server. Never serve it directly.
    SESSION_VIDEO_DIR: z.string().min(1).default("private-session-videos"),
    // The largest video a teacher can upload, in megabytes
    SESSION_VIDEO_MAX_MB: z.coerce.number().int().min(10).max(4096).default(1024),
    // How long a link to watch a video works. Long enough to watch a whole session.
    SESSION_VIDEO_LINK_SECONDS: z.coerce.number().int().min(60).max(86400).default(10800),
    // How many days a video is kept before it is deleted
    SESSION_VIDEO_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(14),
    // The folder with the reference recitation of the 25 ayat (001001.mp3 ...), the registered files
    // of docs/ai/model-register.md §4. Without it the API serves the text and the word timings,
    // and no audio.
    REFERENCE_AUDIO_DIR: z.string().min(1).optional(),
    // The folder with Ismail's letter recordings (asmaa_al_huruf/ and aswat_al_huruf/, kept out of
    // git). Without it the Arabic planet's letters have no sound.
    LETTER_AUDIO_DIR: z.string().min(1).optional(),
    // The folder for the pet's voice of the content admin's Arabic words and sentences: the takes
    // and the approved clips (W-….wav). Without it no voice can be made, and those items wait.
    ARABIC_VOICE_DIR: z.string().min(1).optional(),
    // "Today" for families: the day of the daily summary (BE-11) and of the daily plan (BE-04)
    // is a day in this time zone, for example Asia/Amman
    FAMILY_TIME_ZONE: z
      .string()
      .default("UTC")
      .refine(isTimeZone, "must be a time zone name such as Asia/Amman"),
    // The first day of the week, 0 = Sunday, 1 = Monday ... 6 = Saturday. The planner reviews mistakes on it.
    WEEK_STARTS_ON: z.coerce.number().int().min(0).max(6).default(1),
    // The slot a weekly lesson takes in the teacher's week, in minutes (BE-08). Lessons start on a
    // multiple of it, so two lessons of one teacher can never overlap, and the teacher is busy for
    // all of it.
    BOOKING_MINUTES: z.coerce.number().int().min(15).max(120).multipleOf(15).default(60),
    // How long the live lesson itself lasts, inside its slot. This is what parents are shown.
    LESSON_MINUTES: z.coerce.number().int().min(15).max(120).default(45),
    // Whether the teacher who reviews a child may listen to a recording to decide a note
    // (FR-QUR-006). Unset: on when recordings are kept (withAudioDecision).
    TEACHER_RECORDING_ACCESS: z.enum(["off", "on"]).optional(),
    // The share of accepted ayat a teacher checks too, in percent (BE-10 review sample)
    REVIEW_SAMPLE_PERCENT: z.coerce.number().int().min(0).max(100).default(10),
    // Payments with PayPal. off: no plan can be bought. mock: development only, nothing leaves the
    // server. The keys come from developer.paypal.com and are secrets.
    PAYPAL_MODE: z.enum(["off", "mock", "sandbox", "live"]).default("off"),
    PAYPAL_CLIENT_ID: z.string().min(1).optional(),
    PAYPAL_CLIENT_SECRET: z.string().min(1).optional(),
    PAYPAL_WEBHOOK_ID: z.string().min(1).optional(),
    // Cards too, in PayPal's own fields on our page. PayPal must approve the business account for them
    // first (Advanced Credit and Debit Card Payments). The mock always has them.
    PAYPAL_CARDS: z.enum(["off", "on"]).default("off"),
    // Free days before a family's first payment, once per family. 0: no trial
    BILLING_TRIAL_DAYS: z.coerce.number().int().min(0).max(90).default(0),
    // "off" lets the admins in with only their password, whatever Settings says. For when the emailed
    // codes stop arriving and nobody could open Settings (docs/contracts/admin-two-step.md).
    ADMIN_TWO_STEP: z.enum(["off"]).optional(),
    // How many proxies sit in front of the API (0 = none). Needed behind a load balancer, so that
    // each client has its own rate limit instead of all sharing the proxy's address.
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  })
  .transform(withAudioDecision)
  // SEC-003: outside development the database must be reached over TLS and must not be local
  .superRefine((env, ctx) => {
    if (env.CONTENT_MEDIA_STORE === "s3") {
      for (const setting of ["CONTENT_MEDIA_S3_BUCKET", "CONTENT_MEDIA_S3_REGION"]) {
        if (!env[setting]) {
          ctx.addIssue({
            code: "custom",
            path: [setting],
            message: "is required when CONTENT_MEDIA_STORE is s3",
          });
        }
      }

      if (
        env.CONTENT_MEDIA_S3_BUCKET &&
        (env.CONTENT_MEDIA_S3_BUCKET === env.AUDIO_S3_BUCKET ||
          env.CONTENT_MEDIA_S3_BUCKET === env.PHOTO_S3_BUCKET)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["CONTENT_MEDIA_S3_BUCKET"],
          message: "Content media must use a separate bucket",
        });
      }
    }
    const problem = databaseUrlProblem(env.NODE_ENV, env.DATABASE);
    if (problem) ctx.addIssue({ code: "custom", path: ["DATABASE"], message: problem });

    for (const { setting, message } of [
      ...audioSettingProblems(env),
      ...photoSettingProblems(env),
      ...mailSettingProblems(env),
      ...paypalSettingProblems(env),
    ]) {
      ctx.addIssue({ code: "custom", path: [setting], message });
    }
  });

const result = schema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment configuration:");
  for (const issue of result.error.issues) {
    console.error(` - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

const env = result.data;

const config = Object.freeze({
  nodeEnv: env.NODE_ENV,
  port: env.PORT,
  databaseUrl: env.DATABASE.replace("<PASSWORD>", encodeURIComponent(env.DATABASE_PASSWORD)),
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  childSessionMinutes: env.CHILD_SESSION_MINUTES,
  clientOrigin: env.CLIENT_ORIGIN,
  resendApiKey: env.RESEND_API_KEY,
  mailFrom: env.MAIL_FROM,
  googleClientId: env.GOOGLE_CLIENT_ID,
  aiServiceUrl: env.AI_SERVICE_URL,
  aiTimeoutMs: env.AI_TIMEOUT_MS,
  voiceServiceUrl: env.VOICE_SERVICE_URL,
  translateServiceUrl: env.TRANSLATE_SERVICE_URL,
  translateTimeoutMs: env.TRANSLATE_TIMEOUT_MS,
  voiceTimeoutMs: env.VOICE_TIMEOUT_MS,
  apiRateLimit: env.API_RATE_LIMIT,
  authRateLimit: env.AUTH_RATE_LIMIT,
  uploadRateLimit: env.UPLOAD_RATE_LIMIT,
  cacheTtlSeconds: env.CACHE_TTL_SECONDS,
  trustProxy: env.TRUST_PROXY,
  adminTwoStepOff: env.ADMIN_TWO_STEP === "off",
  uploadDir: path.resolve(env.UPLOAD_DIR),
  photoStore: env.PHOTO_STORE,
  contentMediaDir: path.resolve(env.CONTENT_MEDIA_DIR),
  contentMediaStore: env.CONTENT_MEDIA_STORE,
  contentMediaS3Bucket: env.CONTENT_MEDIA_S3_BUCKET,
  contentMediaS3Region: env.CONTENT_MEDIA_S3_REGION,
  contentMediaS3Endpoint: env.CONTENT_MEDIA_S3_ENDPOINT,
  ffmpegPath: env.FFMPEG_PATH ?? null,
  photoS3Bucket: env.PHOTO_S3_BUCKET,
  photoS3Region: env.PHOTO_S3_REGION,
  photoS3Endpoint: env.PHOTO_S3_ENDPOINT,
  photoEncryptionKey: env.PHOTO_ENCRYPTION_KEY,
  audioRetentionDays: env.AUDIO_RETENTION_DAYS,
  audioDir: path.resolve(env.AUDIO_DIR),
  familyTimeZone: env.FAMILY_TIME_ZONE,
  weekStartsOn: env.WEEK_STARTS_ON,
  bookingMinutes: env.BOOKING_MINUTES,
  lessonMinutes: Math.min(env.LESSON_MINUTES, env.BOOKING_MINUTES),
  reviewSamplePercent: env.REVIEW_SAMPLE_PERCENT,
  teacherRecordingAccess: env.TEACHER_RECORDING_ACCESS === "on",
  referenceAudioDir: env.REFERENCE_AUDIO_DIR ? path.resolve(env.REFERENCE_AUDIO_DIR) : null,
  letterAudioDir: env.LETTER_AUDIO_DIR ? path.resolve(env.LETTER_AUDIO_DIR) : null,
  arabicVoiceDir: env.ARABIC_VOICE_DIR ? path.resolve(env.ARABIC_VOICE_DIR) : null,
  audioEncryptionKey: env.AUDIO_ENCRYPTION_KEY,
  audioTokenSecret: env.AUDIO_TOKEN_SECRET,
  audioLinkSeconds: env.AUDIO_LINK_SECONDS,
  sessionVideoKey: env.SESSION_VIDEO_ENCRYPTION_KEY ?? null,
  sessionVideoDir: env.SESSION_VIDEO_DIR,
  sessionVideoMaxBytes: env.SESSION_VIDEO_MAX_MB * 1024 * 1024,
  sessionVideoLinkSeconds: env.SESSION_VIDEO_LINK_SECONDS,
  sessionVideoRetentionDays: env.SESSION_VIDEO_RETENTION_DAYS,
  paypalMode: env.PAYPAL_MODE,
  paypalClientId: env.PAYPAL_CLIENT_ID,
  paypalClientSecret: env.PAYPAL_CLIENT_SECRET,
  paypalWebhookId: env.PAYPAL_WEBHOOK_ID,
  paypalCards: env.PAYPAL_CARDS === "on",
  billingTrialDays: env.BILLING_TRIAL_DAYS,
  audioStore: env.AUDIO_STORE,
  audioS3Bucket: env.AUDIO_S3_BUCKET,
  audioS3Region: env.AUDIO_S3_REGION,
  audioS3Endpoint: env.AUDIO_S3_ENDPOINT,
});

export default config;
