// The platform's settings (docs/contracts/admin-settings.md): what each one is, and its value now.
// This is the only place the rest of the code reads them from. Each request reads the saved ones
// first (loadSettings, in authenticate), so every server uses a change at once; the jobs read them twice a minute.
import mongoose from "mongoose";
import { z } from "zod";
import PlatformSettings, { SETTINGS_ID } from "../Models/PlatformSettings.js";
import { LANGUAGES } from "../constants/index.js";
import AppError from "../utils/AppError.js";
import config from "./env.js";
import { usePlatformSettings } from "./platformZone.js";
import { useMailAccount } from "./mailAccount.js";

const oneOf = (options) => z.literal(options);

/** The web app's address alone, such as https://tibyankids.com. A laptop may use http. */
const siteAddress = z
  .url({ protocol: config.nodeEnv === "development" ? /^https?$/ : /^https$/ })
  .max(200)
  .transform((url) => new URL(url))
  .refine(
    (url) => url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password,
    "Only the address of the site, without a page",
  )
  .transform((url) => url.origin);

/** One of our accounts: a full https link on that network's own site. null takes it off. */
const accountOn = (...sites) =>
  z
    .string()
    .trim()
    .max(200)
    .refine((link) => {
      if (!URL.canParse(link)) return false;
      const { protocol, hostname, pathname, port, username, password } = new URL(link);
      const there = sites.some((site) => hostname === site || hostname.endsWith("." + site));
      const plain = protocol === "https:" && !port && !username && !password;
      return there && plain && pathname !== "/";
    }, "Not a link to an account on this site")
    .nullable();

// state: "active" (the code enforces it), "saved_only" (kept, and nothing uses it yet), "locked"
// (never changes) or "unavailable" (the platform cannot do it). risk: the admin confirms it is them.
const defined = {
  timeZone: {
    section: "general",
    state: "active",
    // Where nobody saved one: the host's FAMILY_TIME_ZONE
    default: config.familyTimeZone,
    options: [
      "Asia/Amman",
      "Asia/Riyadh",
      "Asia/Kuwait",
      "Asia/Qatar",
      "Asia/Dubai",
      "Asia/Baghdad",
      "Asia/Beirut",
      "Africa/Cairo",
      "Europe/Istanbul",
      "Europe/London",
      "UTC",
    ],
  },
  supportEmail: {
    section: "general",
    // In the emails about a suspended, deactivated or deleted account
    state: "active",
    default: null,
    // The audit log keeps at most 200 characters
    check: z.string().trim().toLowerCase().max(200).email(),
  },
  // In the landing page's footer, which shows only the saved ones
  instagramUrl: {
    section: "general",
    state: "active",
    default: null,
    check: accountOn("instagram.com"),
  },
  youtubeUrl: {
    section: "general",
    state: "active",
    default: null,
    check: accountOn("youtube.com"),
  },
  facebookUrl: {
    section: "general",
    state: "active",
    default: null,
    check: accountOn("facebook.com", "fb.com"),
  },
  whatsappNumber: {
    section: "general",
    state: "active",
    default: null,
    // With the country code, which a link to WhatsApp needs
    check: z
      .string()
      .regex(/^\+[1-9]\d{7,14}$/, "A number with its country code, such as +962...")
      .nullable(),
  },
  defaultLanguage: { section: "general", state: "active", default: "ar", options: [...LANGUAGES] },
  // Until an admin saves a value, the ones below follow the server's own variables (config/env.js)
  siteAddress: {
    section: "site",
    // In the links of every email, PayPal's way back, and the browsers' right to call the API
    state: "active",
    risk: true,
    default: config.clientOrigin,
    check: siteAddress,
  },
  googleClientId: {
    section: "site",
    state: "active",
    risk: true,
    default: config.googleClientId ?? null,
    // null turns "Continue with Google" off
    check: z
      .string()
      .trim()
      .max(200)
      .regex(/^[\w-]+\.apps\.googleusercontent\.com$/, "This is not a Google client id")
      .nullable(),
  },
  childSessionMinutes: {
    section: "site",
    state: "active",
    default: config.childSessionMinutes,
    min: 5,
    max: 1440,
  },
  trialDays: {
    section: "learning",
    state: "active",
    risk: true,
    default: config.billingTrialDays,
    min: 0,
    max: 90,
  },
  lessonMinutes: {
    section: "learning",
    state: "active",
    default: config.lessonMinutes,
    min: 15,
    // A lesson never passes its slot in the teacher's week
    max: config.bookingMinutes,
  },
  reviewSamplePercent: {
    section: "learning",
    state: "active",
    default: config.reviewSamplePercent,
    min: 0,
    max: 100,
  },
  parentConsent: { section: "safety", state: "locked", risk: true, default: true },
  childDataReason: {
    section: "safety",
    state: "active",
    risk: true,
    default: false,
    check: z.boolean(),
  },
  auditRetentionDays: {
    section: "safety",
    // Nothing may delete audit events until the policy is approved
    state: "saved_only",
    risk: true,
    default: null,
    min: 30,
    max: 3650,
  },
  inactiveChildMonths: {
    section: "safety",
    // Nothing may delete a child's account until the policy is approved
    state: "saved_only",
    risk: true,
    default: null,
    options: [12, 24, 36],
  },
  adminTwoStep: {
    section: "security",
    // The server can turn it off for everyone, see ADMIN_TWO_STEP in env.js
    state: config.adminTwoStepOff ? "unavailable" : "active",
    risk: true,
    default: false,
    ...(config.adminTwoStepOff ? {} : { check: z.boolean() }),
  },
  adminIdleMinutes: {
    section: "security",
    state: "active",
    risk: true,
    // No limit until an admin chooses one
    default: null,
    options: [15, 30, 60, 120],
  },
  reauthMinutes: {
    section: "security",
    state: "active",
    risk: true,
    default: 5,
    options: [2, 5, 10, 15],
  },
  // Requests in 15 minutes. The lowest values keep a mistake from closing the platform to everyone
  apiRateLimit: {
    section: "security",
    state: "active",
    risk: true,
    default: config.apiRateLimit,
    min: 300,
    max: 20000,
  },
  authRateLimit: {
    section: "security",
    state: "active",
    risk: true,
    default: config.authRateLimit,
    min: 10,
    max: 200,
  },
  uploadRateLimit: {
    section: "security",
    state: "active",
    risk: true,
    default: config.uploadRateLimit,
    min: 10,
    max: 500,
  },
};

export const SETTINGS = Object.freeze(
  Object.fromEntries(
    Object.entries(defined).map(([key, setting]) => {
      // The host's own time zone can always be chosen again
      const options =
        setting.options && setting.default !== null && !setting.options.includes(setting.default)
          ? [setting.default, ...setting.options]
          : setting.options;
      const check =
        setting.check ??
        (options
          ? oneOf(options)
          : setting.min !== undefined && z.number().int().min(setting.min).max(setting.max));
      return [key, { risk: false, ...setting, options, check }];
    }),
  ),
);

export const DEFAULT_SETTINGS = Object.freeze(
  Object.fromEntries(Object.entries(SETTINGS).map(([key, setting]) => [key, setting.default])),
);

/** The saved values over the defaults. A name this version does not know is left out. */
export const effective = (values = {}) =>
  Object.fromEntries(
    Object.entries(DEFAULT_SETTINGS).map(([key, value]) => [
      key,
      // A saved null counts: it turns Google sign-in off, although the server has a client id
      Object.hasOwn(values, key) ? values[key] : value,
    ]),
  );

/** The values now, such as `settings.timeZone`. Read it when it is needed and never keep a copy. */
export const settings = { ...DEFAULT_SETTINGS };
usePlatformSettings(settings);
let version = 0;

export async function refreshSettings() {
  const saved = await PlatformSettings.findById(SETTINGS_ID).lean();
  // An answer that was overtaken by a newer one changes nothing
  if (saved && saved.version < version) return;
  version = saved?.version ?? 0;
  Object.assign(settings, effective(saved?.values));
  if (config.adminTwoStepOff) settings.adminTwoStep = false;
  useMailAccount(saved?.mail);
}

const WAIT_MS = 3000;

/**
 * Reads the saved settings for a request, or refuses it with 503. Going on with old or default values
 * could skip a rule an admin turned on, such as the idle sign-out, so it never does. Without a
 * connection it says so at once, and with one that does not answer after three seconds.
 */
export async function loadSettings() {
  let timer;
  try {
    if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected)
      throw new Error("no database connection");
    const late = new Promise((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("no answer in time")), WAIT_MS);
    });
    await Promise.race([refreshSettings(), late]);
  } catch (error) {
    console.error("Failed to read the platform settings:", error.message);
    throw new AppError(503, "The service is not available, try again", "unavailable");
  } finally {
    clearTimeout(timer);
  }
}

/** For the few routes without a sign-in that use a setting. The others get them in authenticate. */
export async function withSettings(_req, _res, next) {
  await loadSettings();
  next();
}

/** For the jobs, which run without a request. */
export function startSettings() {
  setInterval(() => {
    refreshSettings().catch((error) =>
      console.error("Failed to read the platform settings:", error.message),
    );
  }, 30 * 1000).unref();
  return refreshSettings();
}
