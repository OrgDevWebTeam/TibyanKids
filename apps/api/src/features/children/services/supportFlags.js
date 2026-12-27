import SupportFlag from "../models/SupportFlag.js";
import User from "../../accounts/models/User.js";
import Child from "../models/Child.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";

export const eligible = {
  role: "platform_admin",
  status: "active",
  emailVerifiedAt: { $ne: null },
};
// A family that was checked is not flagged again at once
const SHARED_LOGIN_PAUSE_MS = 30 * 24 * 60 * 60 * 1000;
/** The open flags, or only those raised in `createdAt`. */
export const openCount = (createdAt) =>
  SupportFlag.countDocuments({ status: "open", ...(createdAt ? { createdAt } : {}) });
/** Refuses an owner who is not an active admin. */
export async function checkOwner(owner, session) {
  if (!owner) return;
  const valid = await User.updateOne(
    { ...eligible, _id: { $eq: String(owner) } },
    { $set: { updatedAt: new Date() } },
    { session },
  );
  if (!valid.matchedCount) throw new AppError(409, "Owner is unavailable");
}
/** Flags an account used in two places in one day, at most once in 30 days. */
// Writing on the account makes two requests wait for each other, so there is never a second flag
export const raiseSharedLoginFlag = (userId, places, now) =>
  inTransaction(async (session) => {
    const { matchedCount } = await User.updateOne(
      {
        _id: userId,
        $or: [
          { sharedLoginAt: null },
          { sharedLoginAt: { $lt: new Date(now.getTime() - SHARED_LOGIN_PAUSE_MS) } },
        ],
      },
      { $set: { sharedLoginAt: now } },
      { session, timestamps: false },
    );
    if (!matchedCount) return null;
    const automatic = "shared_login";
    const about = { targetType: "User", targetId: userId, automatic };
    if (await SupportFlag.exists({ ...about, status: { $ne: "resolved" } }).session(session))
      return null;
    const priority = "medium";
    const [flag] = await SupportFlag.create(
      [
        {
          ...about,
          places,
          reason: "Possible shared login",
          description:
            "This account was used from two countries or time zones within 24 hours. It can also be travel, a family living in two places, or a VPN. Ask the account owner before you act.",
          priority,
          history: [{ actor: null, at: now, status: "open", priority, owner: null }],
        },
      ],
      { session },
    );
    await recordAudit({
      action: "support_flag.created",
      target: { type: "SupportFlag", id: flag._id },
      meta: { reason: automatic },
      session,
    });
    return flag._id;
  });
/** The accounts with a flag of this status. */
export const flagSubjects = (status) =>
  SupportFlag.distinct("targetId", {
    targetType: "User",
    status: status === "none" ? { $ne: "resolved" } : status,
  });
/** The open flag of each account, for a list. */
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

/** Flags as the admin sees them, with the names. */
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
      automatic: f.automatic ?? null,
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
            places: f.places ?? null,
            notes: f.notes.map((n) => ({ ...n, author: admin(n.author) })),
            history: f.history.map((h) => ({ ...h, owner: admin(h.owner), actor: admin(h.actor) })),
            resolution: f.resolution ? { ...f.resolution, by: admin(f.resolution.by) } : null,
          }
        : {}),
    };
  });
}
