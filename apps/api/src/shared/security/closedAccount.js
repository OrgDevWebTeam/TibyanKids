// The answer for a closed account. Only after the password or Google was right.
import { noteAudit } from "./audit.js";

const MESSAGES = {
  suspended: "Your account has been suspended",
  deactivated: "Your account has been deactivated",
};

/** Refuses a sign-in to a closed account, and says why. */
export async function refuseClosed(res, { _id, status }) {
  await noteAudit({
    action: "account.sign_in_failed",
    result: "denied",
    target: { type: "User", id: _id },
    meta: { reason: status },
  });
  return res
    .status(403)
    .json({ status: "fail", error: `account_${status}`, message: MESSAGES[status] });
}
