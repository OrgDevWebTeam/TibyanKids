// The platform's settings (docs/contracts/admin-settings.md): what each one is, and its value now.
// This is the only place the rest of the code reads them from. Each request reads the saved ones
// first (loadSettings), so every server uses a change at once; the jobs read them twice a minute.
import { z } from "zod";
import PlatformSettings, { SETTINGS_ID } from "../Models/PlatformSettings.js";
import { LANGUAGES } from "../constants/index.js";
import config from "./env.js";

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
let version = 0;

export async function refreshSettings() {
  const saved = await PlatformSettings.findById(SETTINGS_ID).lean();
  // An answer that was overtaken by a newer one changes nothing
  if (saved && saved.version < version) return;
  version = saved?.version ?? 0;
  Object.assign(settings, effective(saved?.values));
}

export async function loadSettings(_req, _res, next) {
  await refreshSettings();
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
