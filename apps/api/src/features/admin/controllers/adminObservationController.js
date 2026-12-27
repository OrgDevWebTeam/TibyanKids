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

export async function listAdminObservations(req, res) {
  const parsed = querySchema.safeParse(req.query);

  if (!parsed.success) {
    throw new AppError(400, "Invalid pagination parameters");
  }

  const { page, limit } = parsed.data;

  const [result] = await ParentObservation.aggregate([
    {
      $lookup: {
        from: Child.collection.name,
        let: {
          childId: "$childId",
          familyId: "$familyId",
        },
        pipeline: [
          {
            $match: {
              status: "active",
              $expr: {
                $and: [{ $eq: ["$_id", "$$childId"] }, { $eq: ["$familyId", "$$familyId"] }],
              },
            },
          },
          {
            $project: {
              _id: 1,
              name: 1,
            },
          },
        ],
        as: "child",
      },
    },
    { $unwind: "$child" },
    {
      $lookup: {
        from: TaskAssignment.collection.name,
        let: {
          assignmentId: "$assignmentId",
          childId: "$childId",
          familyId: "$familyId",
        },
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
    },
    { $unwind: "$assignment" },
    {
      $facet: {
        metadata: [{ $count: "total" }],
        observations: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $lookup: {
              from: Content.collection.name,
              localField: "assignment.taskId",
              foreignField: "_id",
              pipeline: [
                {
                  $project: {
                    _id: 1,
                    title: 1,
                    domain: 1,
                  },
                },
              ],
              as: "task",
            },
          },
          {
            $unwind: {
              path: "$task",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $project: {
              _id: 0,
              id: "$_id",
              assignmentId: 1,
              child: {
                id: "$child._id",
                name: "$child.name",
              },
              task: {
                $cond: [
                  { $ifNull: ["$task._id", false] },
                  {
                    id: "$task._id",
                    title: "$task.title",
                    domain: "$task.domain",
                  },
                  null,
                ],
              },
              status: 1,
              createdAt: 1,
            },
          },
        ],
      },
    },
  ]);

  const observations = result?.observations ?? [];
  const total = result?.metadata?.[0]?.total ?? 0;

  const childIds = [...new Set(observations.map((item) => String(item.child.id)))];

  for (const childId of childIds) {
    await recordAudit({
      actor: req.user,
      action: "child.data_accessed",
      target: {
        type: "Child",
        id: childId,
      },
    });
  }
  res.set("Cache-Control", "no-store");
  res.status(200).json({
    status: "success",
    count: observations.length,
    observations,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
}
