import SupportFlag from "../Models/SupportFlag.js";
import User from "../Models/User.js";
import Child from "../Models/Child.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";

export const eligible = {
  role: "platform_admin",
  status: "active",
  emailVerifiedAt: { $ne: null },
};
const RECOVERY_FAILED = "Account recovery verification failed";
export const openCount = () => SupportFlag.countDocuments({ status: "open" });
export async function checkOwner(owner, session) {
  if (!owner) return;
  const valid = await User.updateOne(
    { ...eligible, _id: { $eq: String(owner) } },
    { $set: { updatedAt: new Date() } },
    { session },
  );
  if (!valid.matchedCount) throw new AppError(409, "Owner is unavailable");
}
/** The flag for a failed account recovery: the case's own, or one already raised, or a new one. */
export async function raiseRecoveryFlag(req, { userId, flagId }, session) {
  const open = { targetType: "User", targetId: userId, status: { $ne: "resolved" } };
  const existing =
    (flagId && (await SupportFlag.findOne({ ...open, _id: flagId }).session(session))) ||
    (await SupportFlag.findOne({ ...open, reason: RECOVERY_FAILED }).session(session));
  if (existing) return existing._id;
  const priority = "high";
  const [flag] = await SupportFlag.create(
    [
      {
        targetType: "User",
        targetId: userId,
        creator: req.user._id,
        reason: RECOVERY_FAILED,
        description:
          "Three wrong recovery codes. Recovery is paused for 24 hours. The account did not change.",
        priority,
        history: [{ actor: req.user._id, at: new Date(), status: "open", priority, owner: null }],
      },
    ],
    { session },
  );
  await recordAudit({
    actor: req.user,
    action: "support_flag.created",
    target: { type: "SupportFlag", id: flag._id },
    session,
  });
  return flag._id;
}
export const flagSubjects = (status) =>
  SupportFlag.distinct("targetId", {
    targetType: "User",
    status: status === "none" ? { $ne: "resolved" } : status,
  });
export async function summaries(ids) {
  const rows = await SupportFlag.find({
    targetType: "User",
    targetId: { $in: ids },
    status: { $ne: "resolved" },
  })
    .select("targetId status priority")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  return Map.groupBy(rows, (r) => String(r.targetId));
}

export async function showFlags(flags, actor, detail = false) {
  const childIds = flags.filter((f) => f.targetType === "Child").map((f) => f.targetId);
  const userIds = flags
    .flatMap((f) => [
      f.targetType === "User" ? f.targetId : null,
      f.owner,
      ...(detail
        ? [
            f.creator,
            f.resolution?.by,
            ...f.notes.map((n) => n.author),
            ...f.history.flatMap((h) => [h.actor, h.owner]),
          ]
        : []),
    ])
    .filter(Boolean);
  const [accounts, kids] = await Promise.all([
    User.find({ _id: { $in: userIds } })
      .select("name status emailVerifiedAt role")
      .lean(),
    childIds.length
      ? Child.find({ _id: { $in: childIds }, status: "active" })
          .select("name")
          .lean()
      : [],
  ]);
  for (const kid of kids)
    await recordAudit({
      actor,
      action: "child.data_accessed",
      target: { type: "Child", id: kid._id },
      meta: { reason: "support flag" },
    });
  const users = new Map(accounts.map((u) => [String(u._id), u]));
  const children = new Map(kids.map((c) => [String(c._id), c.name]));
  const admin = (id) => (id ? { id, name: users.get(String(id))?.name ?? null } : null);
  return flags.map((f) => {
    const child = f.targetType === "Child",
      user = users.get(String(f.targetId));
    const target = child
      ? { type: "Child", name: children.get(String(f.targetId)) ?? null }
      : {
          type: "User",
          id: user?._id,
          name: user?.name ?? null,
          role: user?.role,
          status: user?.status === "active" && !user.emailVerifiedAt ? "pending" : user?.status,
        };
    return {
      id: f._id,
      reference: f.reference,
      reason: f.reason,
      priority: f.priority,
      status: f.status,
      createdAt: f.createdAt,
      owner: admin(f.owner),
      target,
      ...(detail
        ? {
            version: f.version,
            creator: admin(f.creator),
            description: f.description,
            notes: f.notes.map((n) => ({ ...n, author: admin(n.author) })),
            history: f.history.map((h) => ({ ...h, owner: admin(h.owner), actor: admin(h.actor) })),
            resolution: f.resolution ? { ...f.resolution, by: admin(f.resolution.by) } : null,
          }
        : {}),
    };
  });
}
