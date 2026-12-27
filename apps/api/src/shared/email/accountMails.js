// Tells a person by email what happened to their account. It never throws: the change is saved already.
import { settings } from "../settings/platformSettings.js";
import { mailer } from "./mailer.js";

/** Emails an account's change, once for each `key`; true when it was sent. */
export async function mailAccountStatus(user, { kind, reason, key }) {
  // An address nobody proved is theirs gets nothing: it can be a stranger's
  if (!user.emailVerifiedAt) return false;
  try {
    const sent = await mailer.sendAccountStatusEmail({
      to: user.email,
      key,
      kind,
      reason,
      parent: user.role === "parent",
      supportEmail: settings.supportEmail ?? null,
    });
    return sent !== false;
  } catch (error) {
    console.error(`Account email (${kind}, ${key}) failed: ${error.message}`);
    return false;
  }
}
