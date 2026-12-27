// The Platform Admin's Settings page (docs/contracts/admin-settings.md). What a setting allows and
// whether it is high risk is decided here, never by the page.
import PlatformSettings, { SETTINGS_ID } from "../../../shared/models/PlatformSettings.js";
import {
  SETTINGS,
  effective,
  refreshSettings,
  settings,
} from "../../../shared/settings/platformSettings.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { codesReach } from "./adminTwoStepController.js";
import { asActiveAdmin } from "../services/adminUsers.js";

/** One setting: its value, and what it may be. */
const describe = (key, value) => {
  const { section, state, risk, options, min, max } = SETTINGS[key];
  return { section, state, risk, options, min, max, value };
};

/** Every setting, with the version it was read at. */
const show = (saved) => ({
  version: saved?.version ?? 0,
  settings: Object.fromEntries(
    Object.entries(effective(saved?.values)).map(([key, value]) => [key, describe(key, value)]),
  ),
});

/** GET /admin/settings */
export async function getSettings(_req, res) {
  const saved = await PlatformSettings.findById(SETTINGS_ID).lean();
  res.set("Cache-Control", "no-store").json({ status: "success", ...show(saved) });
}

/** Writes a refused change in the audit log. */
async function refused(req, reason) {
  await recordAudit({
    actor: req.user,
    action: "access.denied",
    result: "denied",
    meta: { reason: "settings: " + reason },
  });
}

/** Runs a check of the password confirmation only when a changed setting is high risk. */
export const whenHighRisk = (check) => (req, res, next) =>
  Object.keys(req.body?.changes ?? {}).some(
    (key) => Object.hasOwn(SETTINGS, key) && SETTINGS[key].risk,
  )
    ? check(req, res, next)
    : next();

/** Every change is checked before anything is saved, or the password is read. */
export async function checkSettings(req, res, next) {
  const { version, changes, password, ...rest } = req.body ?? {};
  const issues = [];
  const problem = (field, message) => issues.push({ path: [field], message });
  if (Object.keys(rest).length) problem("body", "Unknown field");
  if (!Number.isInteger(version) || version < 0) problem("version", "Version is required");
  const entries =
    changes && typeof changes === "object" && !Array.isArray(changes)
      ? Object.entries(changes)
      : [];
  if (!entries.length) problem("changes", "Nothing to save");
  const checked = {};
  for (const [key, change] of entries) {
    const setting = Object.hasOwn(SETTINGS, key) ? SETTINGS[key] : null;
    if (!setting || !change || typeof change !== "object" || !("from" in change)) {
      problem(key, "Unknown setting or change");
    } else if (!setting.check) {
      await refused(req, key + " cannot be changed");
      problem(key, "This setting cannot be changed");
    } else {
      const to = setting.check.safeParse(change.to);
      if (!to.success) problem(key, to.error.issues[0].message);
      else if (to.data === change.from) problem(key, "This is already the value");
      else checked[key] = { from: change.from, to: to.data };
    }
  }
  if (issues.length) return invalidInput(res, issues);
  // Turning it on without a code that arrived could lock every admin out, this one first
  if (checked.adminTwoStep?.to === true && !(await codesReach(req.user._id)))
    throw new AppError(409, "Confirm first that codes reach you", "two_step_unconfirmed");
  req.body = { version, changes: checked, ...(password === undefined ? {} : { password }) };
  return next();
}

/** A high-risk change without a password, such as one sent straight to the API. */
export async function needPassword(req, _res, next) {
  const { password } = req.body;
  if (typeof password !== "string" || !password || password.length > 72) {
    await refused(req, "confirmation missing");
    throw new AppError(403, "Confirm that it is you", "confirmation_required");
  }
  next();
}

/** A value as text, for the audit log. */
const text = (value) => (value === null ? "not set" : String(value));

/** Saves the settings, every change or none, with one audit event for each. */
export async function saveSettings(req, res) {
  // `from` is the value the admin saw, so someone else's change is never overwritten
  const { version, changes } = req.body;
  const stale = () => new AppError(409, "The settings changed. Check them again", "stale");
  let result;
  try {
    result = await asActiveAdmin(req, async (session) => {
      const saved = await PlatformSettings.findById(SETTINGS_ID).session(session).lean();
      if ((saved?.version ?? 0) !== version) throw stale();
      const before = effective(saved?.values);
      const values = { ...saved?.values };
      const events = [];
      for (const [key, { from, to }] of Object.entries(changes)) {
        if (before[key] !== from) throw stale();
        values[key] = to;
        const event = await recordAudit({
          actor: req.user,
          action: "settings.updated",
          target: { type: "PlatformSettings" },
          meta: {
            field: key,
            oldValue: text(from),
            newValue: text(to),
            method: req.user.passwordConfirmedAt ? "password" : "none",
          },
          session,
        });
        events.push({ setting: key, auditId: event._id });
      }
      const next = await PlatformSettings.findOneAndUpdate(
        { _id: SETTINGS_ID, version: { $eq: Number(version) } },
        { $set: { values, version: version + 1 } },
        { upsert: version === 0, returnDocument: "after", session },
      ).lean();
      if (!next) throw stale();
      return { next, events };
    });
  } catch (error) {
    // Two admins saved the first change ever at the same moment
    if (error.code === 11000) throw stale();
    throw error;
  }
  await refreshSettings();
  res
    .set("Cache-Control", "no-store")
    .json({ status: "success", ...show(result.next), events: result.events });
}

/** GET /platform: what a visitor without an account needs. No other setting is public. */
export function getPublicSettings(_req, res) {
  // All are public: Google's client id is in every page that shows its button, and the support
  // email, accounts and number are for whoever wants to reach us
  res.json({
    defaultLanguage: settings.defaultLanguage,
    googleClientId: settings.googleClientId,
    supportEmail: settings.supportEmail,
    instagramUrl: settings.instagramUrl,
    youtubeUrl: settings.youtubeUrl,
    facebookUrl: settings.facebookUrl,
    whatsappNumber: settings.whatsappNumber,
  });
}
