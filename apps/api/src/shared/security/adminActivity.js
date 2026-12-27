// Signs an admin out after a time without a request (settings.adminIdleMinutes). The time is kept
// here and not in the browser, so a copied or forgotten login stops working too.
import { createHash } from "node:crypto";
import { AdminSession } from "../../features/progress/models/SessionState.js";
import { settings } from "../settings/platformSettings.js";

export const ADMIN_ROLES = ["content_admin", "reviewer", "platform_admin"];
// How precisely the last use is kept, so that most requests write nothing
const STEP_MS = 10 * 1000;

/**
 * True when this login may go on, and notes that it was used. It is noted without a limit too, so a
 * new or shorter limit applies to logins that are already open. One that ended never works again,
 * not even after the limit is raised.
 */
export async function keepAdminSession(token, payload, now = new Date()) {
  const _id = createHash("sha256").update(token).digest("hex");
  const limit = settings.adminIdleMinutes;
  const found = await AdminSession.findById(_id).lean();
  if (found?.endedAt) return false;
  // Never seen: it was last used when it was made
  const last = found?.lastSeenAt ?? new Date(payload.iat * 1000);
  const expired = limit !== null && now - last > limit * 60 * 1000;
  if (!expired && found && now - last < STEP_MS) return true;
  try {
    await AdminSession.updateOne(
      { _id, endedAt: null },
      {
        $set: expired ? { endedAt: now, lastSeenAt: last } : { lastSeenAt: now },
        $setOnInsert: { expiresAt: new Date(payload.exp * 1000) },
      },
      { upsert: true },
    );
  } catch (error) {
    // Another request made or ended it at the same moment
    if (error.code !== 11000) throw error;
    return !expired && !(await AdminSession.exists({ _id, endedAt: { $ne: null } }));
  }
  return !expired;
}
