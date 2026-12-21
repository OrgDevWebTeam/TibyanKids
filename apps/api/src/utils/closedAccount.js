// The answer when someone proved who they are, but an admin suspended or deactivated the account
// (docs/contracts/login.md). Use it only after the password or Google was right.
const MESSAGES = {
  suspended: "Your account has been suspended",
  deactivated: "Your account has been deactivated",
};

export function refuseClosed(res, { status }) {
  return res
    .status(403)
    .json({ status: "fail", error: `account_${status}`, message: MESSAGES[status] });
}
