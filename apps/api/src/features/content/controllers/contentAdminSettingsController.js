// The content admin's own Admin profile (tibyan v2, "content admin" 434-168251;
// docs/contracts/content-admin-profile.md). The account always comes from the login, never from the
// request.
import User from "../../accounts/models/User.js";

const SWITCHES = ["reviewDecisions", "contentReports", "productNews"];

/** The Admin profile, read again from the database. The reviewer's Settings have no switches. */
async function showAccount(userId) {
  // Not lean: an account from before these settings gets their defaults
  const user = await User.findById(userId);
  const { notifications } = user.preferences;
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    locale: user.preferences.locale,
    joinedAt: user.createdAt,
    passwordChangedAt: user.passwordChangedAt,
    ...(user.role === "content_admin" && {
      notifications: Object.fromEntries(SWITCHES.map((name) => [name, notifications[name]])),
    }),
  };
}

/** GET /content-admin/me */
export async function getMyAccount(req, res) {
  res.status(200).json({ status: "success", account: await showAccount(req.user._id) });
}

/** PATCH /content-admin/me: the name and the site language. Only the fields sent change. */
export async function saveMyAccount(req, res) {
  const { name, locale } = req.body;
  const changes = {};
  if (name !== undefined) changes.name = name;
  if (locale !== undefined) changes["preferences.locale"] = locale;
  await User.updateOne({ _id: req.user._id }, { $set: changes }, { runValidators: true });
  res.status(200).json({ status: "success", account: await showAccount(req.user._id) });
}

/** PATCH /content-admin/me/notifications: only the switches sent change. */
export async function saveMyNotifications(req, res) {
  const at = "preferences.notifications";
  const changes = {};
  for (const name of SWITCHES) {
    if (req.body[name] !== undefined) changes[`${at}.${name}`] = req.body[name];
  }

  // Product news needs a proof of consent, as the parent's: turning it on keeps the date only when
  // it was off. Nothing is emailed for it yet (only codes, sessions and payments are).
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
  res.status(200).json({ status: "success", account: await showAccount(req.user._id) });
}
