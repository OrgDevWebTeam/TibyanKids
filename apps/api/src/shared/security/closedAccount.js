// The answer when someone proved who they are, but an admin suspended or deactivated the account
// (docs/contracts/login.md). Use it only after the password or Google was right.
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
