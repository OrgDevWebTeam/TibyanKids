import SupportFlag, { statuses } from "../Models/SupportFlag.js";
import User from "../Models/User.js";
import Child from "../Models/Child.js";
import AuditEvent from "../Models/AuditEvent.js";
import { recordAudit } from "../utils/audit.js";
import AppError from "../utils/AppError.js";
import { invalidInput } from "../middlewares/validate.js";
import { flagQuery } from "../validations/supportFlagValidation.js";
import { CUSTOMER_ROLES } from "../validations/adminUserValidation.js";
import { eligible, checkOwner, showFlags } from "../services/supportFlags.js";
import { asActiveAdmin } from "./adminUserController.js";

function key(req) {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new AppError(404, "Flag not found");
  return String(req.params.id);
}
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
export async function flagDetail(req, res) {
  const flag = await SupportFlag.findById(key(req))
    .select("+description +notes +history +resolution")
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
function audit(req, id, action, session) {
  return recordAudit({
    actor: req.user,
    action: "support_flag." + action,
    target: { type: "SupportFlag", id },
    session,
  });
}
function snapshot(actor, { status, priority, owner }, at) {
  return { actor, at, status, priority, owner };
}
export async function createFlags(req, res) {
  const { targetType, targetIds, owner, reason, description, priority } = req.body;
  const flags = await asActiveAdmin(req, async (session) => {
    await checkOwner(owner, session);
    const child = targetType === "Child";
    const Model = child ? Child : User;
    const count = await Model.countDocuments({
      _id: { $in: targetIds },
      ...(child ? { status: "active" } : { role: { $in: CUSTOMER_ROLES } }),
    }).session(session);
    if (count !== targetIds.length) throw new AppError(404, "Invalid flag target");
    const result = [];
    for (const targetId of targetIds) {
      const [flag] = await SupportFlag.create(
        [
          {
            targetType,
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
      if (child)
        await recordAudit({
          actor: req.user,
          action: "child.data_accessed",
          target: { type: "Child", id: targetId },
          meta: { reason: "support flag" },
          session,
        });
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

/** One change of an unresolved flag, inside the caller's transaction. */
export async function applyFlagChange(req, id, action, { version, ...input }, session) {
  const flag = await SupportFlag.findById(id).session(session).lean();
  if (!flag) throw new AppError(404, "Flag not found");
  if (flag.status === "resolved" || flag.version !== version)
    throw new AppError(409, "Refresh this flag");
  const at = new Date(),
    actor = req.user._id;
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

export const changeFlag = (action) => async (req, res) => {
  const id = key(req);
  const changed = await asActiveAdmin(req, (session) =>
    applyFlagChange(req, id, action, req.body, session),
  );
  res.json({ status: "success", flag: changed });
};
