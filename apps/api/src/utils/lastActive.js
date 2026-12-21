// When a person last used their account, for the platform admin's Users page
// (docs/contracts/admin-users.md). Only the latest time is kept, never what they did.
import User from "../Models/User.js";

// How precisely it is kept, so that most requests write nothing
export const LAST_ACTIVE_STEP_MS = 5 * 60 * 1000;

/** Notes that the account was used. A failure is only logged: it must never stop the request. */
export async function noteActive(user, now = new Date()) {
  if (user.lastActiveAt && now - user.lastActiveAt < LAST_ACTIVE_STEP_MS) return;
  try {
    await User.updateOne(
      { _id: user._id },
      { $max: { lastActiveAt: now } },
      // Not a change of the account
      { timestamps: false },
    );
  } catch (error) {
    console.error("Failed to note the last activity:", error.message);
  }
}
