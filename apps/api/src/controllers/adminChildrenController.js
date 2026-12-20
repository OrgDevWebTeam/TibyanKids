// The list to pick a child from when a platform admin assigns a teacher (BE-08, FR-ADM-001). Only
// what is needed to tell two children apart: no birth date, photo, levels or anything they did.
import mongoose from "mongoose";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import User from "../Models/User.js";
import { invalidInput } from "../middlewares/validate.js";
import { recordAudit } from "../utils/audit.js";
import { adminChildrenQuery } from "../validations/adminValidation.js";

/** A child by their whole id, or by letters of their name. */
function searchFilter(search) {
  if (/^[0-9a-f]{24}$/i.test(search)) return { _id: new mongoose.Types.ObjectId(search) };
  // Every sign that means something in a pattern is taken as the sign itself
  return { name: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } };
}

/**
 * GET /admin/children?search=&limit=: active children only (a teacher can only be given a child whose
 * parent gave consent), by name. Each search is written to the audit log, without the search text.
 */
export async function listChildren(req, res) {
  const query = adminChildrenQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { search, limit } = query.data;

  const children = await Child.find({ ...searchFilter(String(search)), status: "active" })
    .select("name dateOfBirth familyId")
    .sort({ name: 1, _id: 1 })
    .limit(limit);

  if (query.data.scope === "support") {
    await recordAudit({
      actor: req.user,
      action: "child.data_accessed",
      meta: { reason: "support child search", field: "name" },
    });
    return res
      .set("Cache-Control", "no-store")
      .json({ status: "success", children: children.map((c) => ({ id: c._id, name: c.name })) });
  }
  const familyIds = [...new Set(children.map((child) => String(child.familyId)))];
  const families = await Family.find({ _id: { $in: familyIds } })
    .select("parentId")
    .lean();
  const parents = await User.find({ _id: { $in: families.map((family) => family.parentId) } })
    .select("name")
    .lean();
  const parentName = new Map(parents.map((parent) => [String(parent._id), parent.name ?? null]));
  const parentOf = new Map(
    families.map((family) => [String(family._id), parentName.get(String(family.parentId)) ?? null]),
  );

  const teachers = await TeacherAssignment.aggregate([
    { $match: { childId: { $in: children.map((child) => child._id) }, status: "active" } },
    { $group: { _id: "$childId", count: { $sum: 1 } } },
  ]);
  const teacherCount = new Map(teachers.map((row) => [String(row._id), row.count]));

  await recordAudit({
    actor: req.user,
    action: "child.data_accessed",
    meta: { reason: "admin child search", field: "name" },
  });

  res.set("Cache-Control", "no-store");
  res.status(200).json({
    status: "success",
    children: children.map((child) => ({
      id: child._id,
      name: child.name,
      ageBand: child.ageBand ?? null,
      parentName: parentOf.get(String(child.familyId)) ?? null,
      teachers: teacherCount.get(String(child._id)) ?? 0,
    })),
  });
}
