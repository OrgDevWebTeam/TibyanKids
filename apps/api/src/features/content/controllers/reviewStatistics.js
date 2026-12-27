import { settings } from "../../../shared/settings/platformSettings.js";
import { z } from "zod";
import Content from "../models/Content.js";
import Competency from "../../progress/models/Competency.js";
import User from "../../accounts/models/User.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { OBSERVATION_STATUSES } from "../../tasks/services/familyLoopRules.js";
import { DOMAINS } from "../../../shared/constants.js";
import { startOfDay, addDays } from "../../../shared/days.js";
import AppError from "../../../shared/AppError.js";
import { LEVELS, levelName } from "../services/contentLevels.js";
import { date } from "./reviewOperations.js";

const query = z
  .object({
    from: date.optional(),
    to: date.optional(),
    q: z.string().trim().max(150).optional(),
    domain: z.enum(DOMAINS).optional(),
    level: z.preprocess(levelName, z.enum(LEVELS)).optional(),
    competency: z
      .string()
      .regex(/^[a-f0-9]{24}$/i)
      .optional(),
    sort: z.enum(["total", ...OBSERVATION_STATUSES]).default("total"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

/** The parents' answers of these task versions in the period, newest first. */
function answersOf(taskIds, period) {
  return ParentObservation.aggregate([
    {
      $match: {
        status: { $in: OBSERVATION_STATUSES },
        ...(period ? { createdAt: period } : {}),
      },
    },
    {
      $lookup: {
        from: TaskAssignment.collection.name,
        localField: "assignmentId",
        foreignField: "_id",
        as: "assignment",
      },
    },
    { $unwind: "$assignment" },
    {
      $match: {
        "assignment.taskId": { $in: taskIds },
        $expr: {
          $and: [
            { $eq: ["$assignment.familyId", "$familyId"] },
            { $eq: ["$assignment.childId", "$childId"] },
          ],
        },
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
  ]);
}

/** How often each answer was given. */
const outcomesOf = (answers) => {
  const total = answers.length;
  return {
    total,
    outcomes: Object.fromEntries(
      OBSERVATION_STATUSES.map((k) => {
        const count = answers.filter((a) => a.status === k).length;
        return [k, { count, percent: total ? (100 * count) / total : null }];
      }),
    ),
  };
};

/** The days as moments, for a filter; null for any time. */
const periodOf = (from, to) =>
  from || to
    ? {
        ...(from && { $gte: startOfDay(from, settings.timeZone) }),
        ...(to && { $lt: startOfDay(addDays(to, 1), settings.timeZone) }),
      }
    : null;

/** The versions of each task, by its first version's id. */
async function versionsOf(tasks) {
  const roots = tasks.map((t) => String(t.rootId ?? t._id));
  const versions = await Content.find({
    $or: [{ _id: { $in: roots } }, { rootId: { $in: roots } }],
  })
    .select("rootId")
    .lean();
  return versions;
}

/** GET /content/mission-statistics/:id: one task's answers, each with the parent's note, name and account id. */
export async function taskAnswers(req, res) {
  const parsed = query.pick({ from: true, to: true }).safeParse(req.query);
  if (!parsed.success || !/^[a-f0-9]{24}$/i.test(req.params.id))
    throw new AppError(400, "Invalid filters");
  const { from, to } = parsed.data;
  if (from && to && from > to) throw new AppError(400, "Invalid range");
  const task = await Content.findOne({ _id: { $eq: req.params.id }, type: "task" })
    .select("rootId code title domain level")
    .lean();
  if (!task) throw new AppError(404, "Task not found");
  const versions = await versionsOf([task]);
  const answers = await answersOf(
    versions.map((v) => v._id),
    periodOf(from, to),
  );
  const parents = await User.find({
    _id: { $in: answers.map((a) => a.observedBy).filter(Boolean) },
  })
    .select("name")
    .lean();
  const names = new Map(parents.map((u) => [String(u._id), u.name ?? null]));
  res.set("Cache-Control", "no-store").json({
    task: {
      id: task._id,
      code: task.code ?? null,
      title: task.title,
      domain: task.domain ?? null,
      level: task.level ?? null,
    },
    ...outcomesOf(answers),
    timeZone: settings.timeZone,
    answers: answers.slice(0, 500).map((a) => ({
      id: a._id,
      status: a.status,
      note: a.note ?? null,
      additionalNote: a.additionalNote ?? null,
      at: a.createdAt,
      parent: a.observedBy
        ? { id: a.observedBy, name: names.get(String(a.observedBy)) ?? null }
        : null,
    })),
  });
}

/** How the parents answered each mission. */
export async function missions(req, res) {
  const parsed = query.safeParse(req.query);
  if (!parsed.success) throw new AppError(400, "Invalid filters");
  const { from, to, q, domain, level, competency, sort, order } = parsed.data;
  if (from && to && from > to) throw new AppError(400, "Invalid range");
  // The tasks children can get now, each with the answers to all its versions
  const tasks = await Content.find({
    type: "task",
    status: "published",
    ...(domain && { domain }),
    ...(level && { level }),
    ...(competency && { competencies: competency }),
  })
    .select("rootId code title domain level competencies")
    .lean();
  const words = q?.toLowerCase();
  const matches = tasks.filter(
    (t) =>
      !words || [t.title, String(t._id), t.code ?? ""].some((v) => v.toLowerCase().includes(words)),
  );
  const versions = await versionsOf(matches);
  const rootOf = new Map(versions.map((v) => [String(v._id), String(v.rootId ?? v._id)]));
  const answers = await answersOf(
    versions.map((v) => v._id),
    periodOf(from, to),
  );
  const byRoot = new Map();
  for (const answer of answers) {
    const root = rootOf.get(String(answer.assignment.taskId));
    if (!byRoot.has(root)) byRoot.set(root, []);
    byRoot.get(root).push(answer);
  }
  const options = await Competency.find().select("code name").sort({ code: 1 }).lean();
  const names = new Map(options.map((c) => [String(c._id), c.code]));
  const items = matches.map((t) => ({
    id: t._id,
    code: t.code ?? null,
    title: t.title,
    domain: t.domain,
    level: t.level,
    codes: t.competencies.map((id) => names.get(String(id))).filter(Boolean),
    ...outcomesOf(byRoot.get(String(t.rootId ?? t._id)) ?? []),
  }));
  const value = (i) => (sort === "total" ? i.total : i.outcomes[sort].percent);
  items.sort(
    (a, b) =>
      Number(!a.total) - Number(!b.total) ||
      (value(a) - value(b)) * (order === "asc" ? 1 : -1) ||
      String(a.id).localeCompare(String(b.id)),
  );
  res
    .set("Cache-Control", "no-store")
    .json({ items, options, domains: DOMAINS, timeZone: settings.timeZone });
}
