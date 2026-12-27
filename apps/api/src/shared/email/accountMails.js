// Tells a person by email what happened to their account. It never throws: the change is saved already.
import { settings } from "../settings/platformSettings.js";
import { mailer } from "./mailer.js";

/**
 * `user` has `email`, `role` and `emailVerifiedAt`. An address nobody proved is theirs gets nothing:
 * it can be a stranger's. `key` is a new one for each change, so each is told once.
 * @returns whether the email was sent
 */
export async function mailAccountStatus(user, { kind, reason, key }) {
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
