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

const oneOf = (options) => z.literal(options);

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
    // No screen or email shows a support contact yet
    state: "saved_only",
    default: null,
    // The audit log keeps at most 200 characters
    check: z.string().trim().toLowerCase().max(200).email(),
  },
  defaultLanguage: { section: "general", state: "active", default: "ar", options: [...LANGUAGES] },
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
  adminTwoStep: { section: "security", state: "unavailable", risk: true, default: false },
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
          : setting.min && z.number().int().min(setting.min).max(setting.max));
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
    Object.entries(DEFAULT_SETTINGS).map(([key, value]) => [key, values[key] ?? value]),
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
