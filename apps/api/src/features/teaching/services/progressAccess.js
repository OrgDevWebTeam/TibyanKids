// "Ask for a reason to open child data" (settings.childDataReason): while it is on, a teacher says why
// before a child's progress is shown. The reason is sent in a body, never in an address, and goes to
// the audit log only. Parents never come through here.
import { createHash } from "node:crypto";
import { ProgressAccess } from "../../progress/models/SessionState.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { findAssignedChild } from "./assignedChild.js";

// One reason covers reading this child's progress for this long, in this login
const MINUTES = 15;

/** Which login looks at which child. */
const keyOf = (req, childId) =>
  createHash("sha256")
    .update(JSON.stringify([req.user._id, req.headers.authorization, String(childId)]))
    .digest("hex");

/** The ids, of these children, whose progress this login may not see yet. */
export async function childrenNeedingReason(req, childIds) {
  if (!settings.childDataReason || !childIds.length) return new Set();
  const keys = new Map(childIds.map((id) => [keyOf(req, id), String(id)]));
  const open = await ProgressAccess.find({
    _id: { $in: [...keys.keys()] },
    expiresAt: { $gt: new Date() },
  }).lean();
  for (const { _id } of open) keys.delete(_id);
  return new Set(keys.values());
}

/** Call it after findAssignedChild, in every route that answers with a child's progress. */
export async function requireReason(req, childId) {
  if ((await childrenNeedingReason(req, [childId])).size)
    throw new AppError(403, "Say why you need this child's progress", "reason_required");
}

/** POST /teacher/children/:childId/access */
export async function openProgress(req, res) {
  const found = await findAssignedChild(req, req.params.childId);
  if (!found) throw new AppError(404, "Child not found");
  const expiresAt = new Date(Date.now() + MINUTES * 60 * 1000);
  // No access without its audit event
  await inTransaction(async (session) => {
    await ProgressAccess.updateOne(
      { _id: keyOf(req, found.child._id) },
      { $set: { expiresAt } },
      { upsert: true, session },
    );
    await recordAudit({
      actor: req.user,
      action: "child.data_accessed",
      target: { type: "Child", id: found.child._id },
      meta: { field: "progress", reason: req.body.reason },
      session,
    });
  });
  res.status(201).json({ status: "success", expiresAt });
}
