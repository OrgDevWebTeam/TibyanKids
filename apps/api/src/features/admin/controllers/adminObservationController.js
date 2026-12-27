import { z } from "zod";
import Child from "../../children/models/Child.js";
import Content from "../../content/models/Content.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";

const querySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

/** Adds the observation's child, only while the child is active and in the same family. */
const withChild = {
  $lookup: {
    from: Child.collection.name,
    let: { childId: "$childId", familyId: "$familyId" },
    pipeline: [
      {
        $match: {
          status: "active",
          $expr: { $and: [{ $eq: ["$_id", "$$childId"] }, { $eq: ["$familyId", "$$familyId"] }] },
        },
      },
      { $project: { _id: 1, name: 1 } },
    ],
    as: "child",
  },
};

/** Adds the assignment the observation is about, of the same child and family. */
const withAssignment = {
  $lookup: {
    from: TaskAssignment.collection.name,
    let: { assignmentId: "$assignmentId", childId: "$childId", familyId: "$familyId" },
    pipeline: [
      {
        $match: {
          $expr: {
            $and: [
              { $eq: ["$_id", "$$assignmentId"] },
              { $eq: ["$childId", "$$childId"] },
              { $eq: ["$familyId", "$$familyId"] },
            ],
          },
        },
      },
      { $project: { taskId: 1 } },
    ],
    as: "assignment",
  },
};

/** Adds the task of the assignment. */
const withTask = {
  $lookup: {
    from: Content.collection.name,
    localField: "assignment.taskId",
    foreignField: "_id",
    pipeline: [{ $project: { _id: 1, title: 1, domain: 1 } }],
    as: "task",
  },
};

/** What the admin sees of an observation. */
const observationView = {
  $project: {
    _id: 0,
    id: "$_id",
    assignmentId: 1,
    child: { id: "$child._id", name: "$child.name" },
    task: {
      $cond: [
        { $ifNull: ["$task._id", false] },
        { id: "$task._id", title: "$task.title", domain: "$task.domain" },
        null,
      ],
    },
    status: 1,
    createdAt: 1,
  },
};

/** One page of observations, newest first, and how many there are. */
async function findObservations(page, limit) {
  const [result] = await ParentObservation.aggregate([
    withChild,
    { $unwind: "$child" },
    withAssignment,
    { $unwind: "$assignment" },
    {
      $facet: {
        metadata: [{ $count: "total" }],
        observations: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          withTask,
          { $unwind: { path: "$task", preserveNullAndEmptyArrays: true } },
          observationView,
        ],
      },
    },
  ]);
  return { observations: result?.observations ?? [], total: result?.metadata?.[0]?.total ?? 0 };
}

/** The parents' observations for the admin; each child shown is written in the audit log. */
export async function listAdminObservations(req, res) {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) throw new AppError(400, "Invalid pagination parameters");
  const { page, limit } = parsed.data;
  const { observations, total } = await findObservations(page, limit);

  const childIds = new Set(observations.map((item) => String(item.child.id)));
  for (const id of childIds) {
    await recordAudit({
      actor: req.user,
      action: "child.data_accessed",
      target: { type: "Child", id },
    });
  }
  res.set("Cache-Control", "no-store");
  res.status(200).json({
    status: "success",
    count: observations.length,
    observations,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}
