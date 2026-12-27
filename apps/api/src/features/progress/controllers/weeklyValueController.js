import mongoose from "mongoose";
import Content from "../../content/models/Content.js";
import WeeklyValue from "../models/WeeklyValue.js";
import { weekOf } from "../../../shared/weeks.js";
import { weeklyValueQuery } from "../validation/weeklyValueValidation.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";

/** The week's value, for the admin. */
export async function getAdminWeeklyValue(req, res) {
  const { week } = weeklyValueQuery.parse(req.query);

  const value = await WeeklyValue.findOne({
    week: weekOf(week).from,
  }).lean();

  res.json({
    status: "success",
    weeklyValue: value ?? null,
  });
}

/** Sets the week's value and its tasks. */
export async function setAdminWeeklyValue(req, res) {
  const { week, name, description, taskIds } = req.body;

  const session = await mongoose.startSession();
  let value;

  try {
    await session.withTransaction(async () => {
      const validTasks = await Content.countDocuments({
        _id: { $in: taskIds },
        type: "task",
        status: "published",
        reviewRequired: true,
        reviewedBy: { $exists: true, $ne: null },
        approvedAt: { $exists: true, $ne: null },
      }).session(session);

      if (validTasks !== taskIds.length) {
        throw new AppError(400, "All weekly value tasks must be approved and published");
      }

      value = await WeeklyValue.findOneAndUpdate(
        { week: weekOf(week).from },
        {
          $set: {
            name,
            ...(description !== undefined ? { description } : {}),
            taskIds,
            updatedBy: req.user._id,
          },
        },
        {
          upsert: true,
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      await recordAudit({
        actor: req.user,
        action: "weekly_value.updated",
        target: {
          type: "WeeklyValue",
          id: value._id,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  res.json({
    status: "success",
    weeklyValue: value,
  });
}
