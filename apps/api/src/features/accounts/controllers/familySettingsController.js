// The parent's own settings (FE-08). The family always comes from loadFamily and the account from
// the login, never from the request.
import User from "../models/User.js";
import Family from "../models/Family.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";

const SWITCHES = ["dailyReminder", "weeklyReport", "teacherNotes", "productNews"];

/** The parent's settings screen, read again from the database. */
async function showAccount({ userId, familyId }) {
  // Not lean: an account from before these settings gets their defaults
  const [user, family] = await Promise.all([
    User.findById(userId).select("+googleId +passwordUnset"),
    Family.findById(familyId),
  ]);
  const { notifications } = user.preferences;
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    // Only when it is so: the account can also be confirmed with Google
    ...(user.googleId && { googleLinked: true }),
    // Only when it is so: the parent has no password to type, Google is their only way to confirm
    ...(user.googleId && user.passwordUnset && { passwordUnset: true }),
    country: user.country ?? null,
    locale: family.locale,
    timeZone: family.timeZone ?? null,
    joinedAt: user.createdAt,
    passwordChangedAt: user.passwordChangedAt,
    // Only when the parent consented for their children at sign-up
    ...(user.childConsentAt && { childConsentAt: user.childConsentAt }),
    notifications: Object.fromEntries(SWITCHES.map((name) => [name, notifications[name]])),
  };
}

const mine = (req) => ({ userId: req.user._id, familyId: req.family._id });

/** GET /families/me */
export async function getMyAccount(req, res) {
  res.status(200).json({ status: "success", account: await showAccount(mine(req)) });
}

/**
 * POST /families/me/confirm: "it's me" with Google, for the way out of the child's screens
 * (confirmGoogle.js has checked the token). It changes nothing and gives no new login.
 */
export function confirmMe(_req, res) {
  res.status(200).json({ status: "success" });
}

/** PATCH /families/me: the name, country, site language and time zone. Only the fields sent change. */
export async function saveMyAccount(req, res) {
  const { name, country, locale, timeZone } = req.body;
  const changes = {};
  if (name !== undefined) changes.name = name;
  if (country !== undefined) changes.country = country;

  const familyChanges = {};
  if (locale !== undefined) familyChanges.locale = locale;
  if (timeZone !== undefined) familyChanges.timeZone = timeZone;

  // The language and time zone are on the family and the rest on the user: both are saved, or neither
  await inTransaction(async (session) => {
    const options = { runValidators: true, session };
    if (Object.keys(changes).length > 0) {
      await User.updateOne({ _id: req.user._id }, { $set: changes }, options);
    }
    if (Object.keys(familyChanges).length > 0) {
      await Family.updateOne({ _id: req.family._id }, { $set: familyChanges }, options);
    }
  });
  res.status(200).json({ status: "success", account: await showAccount(mine(req)) });
}

/** PATCH /families/me/notifications: only the switches sent change. */
export async function saveMyNotifications(req, res) {
  const at = "preferences.notifications";
  const changes = {};
  for (const name of SWITCHES) {
    if (req.body[name] !== undefined) changes[`${at}.${name}`] = req.body[name];
  }

  // Product news needs a proof of consent. Turning it on keeps the date, but only when it was off:
  // sending "on" again must not move the date the parent really agreed.
  if (req.body.productNews === true) {
    await User.updateOne(
      { _id: req.user._id, [`${at}.productNews`]: { $ne: true } },
      { $set: { [`${at}.productNews`]: true, "preferences.productNewsConsentAt": new Date() } },
    );
    delete changes[`${at}.productNews`];
  } else if (req.body.productNews === false) {
    changes["preferences.productNewsConsentAt"] = null;
  }

  if (Object.keys(changes).length > 0) {
    await User.updateOne({ _id: req.user._id }, { $set: changes }, { runValidators: true });
  }
  res.status(200).json({ status: "success", account: await showAccount(mine(req)) });
}
