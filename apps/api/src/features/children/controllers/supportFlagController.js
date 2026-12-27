import SupportFlag, { statuses } from "../models/SupportFlag.js";
import User from "../../accounts/models/User.js";
import Child from "../models/Child.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import { recordAudit } from "../../../shared/security/audit.js";
import AppError from "../../../shared/AppError.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { flagQuery } from "../validation/supportFlagValidation.js";
import { ACCOUNT_ROLES } from "../../admin/validation/adminUserValidation.js";
import { eligible, checkOwner, showFlags } from "../services/supportFlags.js";
import { asActiveAdmin } from "../../admin/services/adminUsers.js";

/** The flag's id from the address, or 404. */
function key(req) {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new AppError(404, "Flag not found");
  return String(req.params.id);
}
/** The support flags, filtered and by page. */
export async function listFlags(req, res) {
  const parsed = flagQuery.safeParse(req.query);
  if (!parsed.success) return invalidInput(res, parsed.error.issues);
  const { search, owner, status, priority, page, limit } = parsed.data;
  const filter = {};
  if (owner) filter.owner = owner === "unassigned" ? null : owner;
  if (priority) filter.priority = priority;
  if (search) {
    const pattern = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    const [users, children] = await Promise.all([
      User.distinct("_id", { name: pattern }),
      Child.distinct("_id", { name: pattern, status: "active" }),
    ]);
    filter.$or = [
      { reason: pattern },
      { targetType: "User", targetId: { $in: users } },
      { targetType: "Child", targetId: { $in: children } },
    ];
  }
  const [flags, owners, byStatus] = await Promise.all([
    SupportFlag.find({ ...filter, ...(status ? { status } : {}) })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.find(eligible).sort({ name: 1, _id: 1 }).select("name").lean(),
    Promise.all(statuses.map((value) => SupportFlag.countDocuments({ ...filter, status: value }))),
  ]);
  const counts = Object.fromEntries(statuses.map((s, i) => [s, byStatus[i]]));
  counts.all = byStatus.reduce((a, b) => a + b, 0);
  const total = counts[status ?? "all"];
  res.json({
    status: "success",
    items: await showFlags(flags, req.user),
    owners: owners.map((o) => ({ id: o._id, name: o.name ?? null })),
    counts,
    total,
    page,
    pages: Math.ceil(total / limit),
  });
}
/** One flag with its notes and history. */
export async function flagDetail(req, res) {
  const flag = await SupportFlag.findById(key(req))
    .select("+description +notes +history +resolution +places")
    .lean();
  if (!flag) throw new AppError(404, "Flag not found");
  const [item] = await showFlags([flag], req.user, true);
  const events = await AuditEvent.find({ targetType: "SupportFlag", targetId: flag._id })
    .select("action createdAt result -_id")
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();
  const owners = await User.find(eligible).sort({ name: 1, _id: 1 }).select("name").lean();
  res.json({
    status: "success",
    flag: item,
    events,
    owners: owners.map((o) => ({ id: o._id, name: o.name ?? null })),
  });
}
/** Writes a flag's change in the audit log. */
function audit(req, id, action, session) {
  return recordAudit({
    actor: req.user,
    action: "support_flag." + action,
    target: { type: "SupportFlag", id },
    session,
  });
}
/** How the flag was at one moment, for its history. */
function snapshot(actor, { status, priority, owner }, at) {
  return { actor, at, status, priority, owner };
}
/** Opens a flag on each chosen account. */
export async function createFlags(req, res) {
  const { targetIds, owner, reason, description, priority } = req.body;
  const flags = await asActiveAdmin(req, async (session) => {
    await checkOwner(owner, session);
    const count = await User.countDocuments({
      _id: { $in: targetIds },
      role: { $in: ACCOUNT_ROLES },
    }).session(session);
    if (count !== targetIds.length) throw new AppError(404, "Invalid flag target");
    const result = [];
    for (const targetId of targetIds) {
      const [flag] = await SupportFlag.create(
        [
          {
            targetType: "User",
            targetId,
            owner,
            creator: req.user._id,
            reason,
            description,
            priority,
            history: [snapshot(req.user._id, { priority, owner, status: "open" }, new Date())],
          },
        ],
        { session },
      );
      await audit(req, flag._id, "created", session);
      result.push({
        id: flag._id,
        reference: flag.reference,
        status: flag.status,
        version: flag.version,
      });
    }
    return result;
  });
  res.status(201).json({ status: "success", flags });
}

/** Refuses an admin who is not the flag's owner; a flag without an active owner can be assigned. */
async function checkHandler(flag, action, input, actor, session) {
  if (flag.owner?.equals(actor)) return;
  if (flag.owner && (await User.exists({ ...eligible, _id: flag.owner }).session(session)))
    throw new AppError(403, "Only the assigned admin can handle this flag", "not_owner");
  const assigning = action === "updated" && input.owner;
  const onlyAssigning = assigning && !input.priority && !input.status;
  if (!onlyAssigning && !(assigning && String(input.owner) === String(actor)))
    throw new AppError(403, "Assign this flag first", "not_assigned");
}

/** One change of an unresolved flag, inside the caller's transaction. */
export async function applyFlagChange(req, id, action, { version, ...input }, session) {
  const flag = await SupportFlag.findById(id).session(session).lean();
  if (!flag) throw new AppError(404, "Flag not found");
  if (flag.status === "resolved" || flag.version !== version)
    throw new AppError(409, "Refresh this flag");
  const at = new Date(),
    actor = req.user._id;
  await checkHandler(flag, action, input, actor, session);
  const update = { $inc: { version: 1 } };
  if (action === "noted") {
    update.$push = { notes: { author: actor, text: String(input.text), at } };
  } else {
    if (action === "updated") {
      if (input.status && flag.status !== "open")
        throw new AppError(409, "Flag already in progress");
      const { owner, priority, status } = input;
      if (owner !== undefined) await checkOwner(owner, session);
      update.$set = {
        ...(owner === undefined ? {} : { owner: owner && String(owner) }),
        ...(priority ? { priority: String(priority) } : {}),
        ...(status ? { status: "in_progress" } : {}),
      };
    } else {
      const { outcome, note } = input;
      update.$set = {
        status: "resolved",
        resolution: { by: actor, at, outcome: String(outcome), note: String(note) },
      };
    }
    update.$push = { history: snapshot(actor, { ...flag, ...update.$set }, at) };
  }
  const result = await SupportFlag.findOneAndUpdate(
    { _id: { $eq: String(id) }, version: { $eq: Number(version) }, status: { $ne: "resolved" } },
    update,
    { session, runValidators: true, returnDocument: "after" },
  ).select("version status");
  if (!result) throw new AppError(409, "Refresh this flag");
  await audit(req, id, action, session);
  return { id, status: result.status, version: result.version };
}

/** Makes the handler for one change of a flag. */
export const changeFlag = (action) => async (req, res) => {
  const id = key(req);
  const changed = await asActiveAdmin(req, (session) =>
    applyFlagChange(req, id, action, req.body, session),
  );
  res.json({ status: "success", flag: changed });
};
