import { settings } from "../../../shared/settings/platformSettings.js";
import { z } from "zod";
import Content from "../models/Content.js";
import Competency from "../../progress/models/Competency.js";
import Progress from "../../progress/models/Progress.js";
import User from "../../accounts/models/User.js";
import { bandsOf, levelsOf } from "../../tasks/services/contentLinking.js";
import { lineageFilter } from "./contentController.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { publishedContentCache } from "../../../shared/database/readCaches.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { OBSERVATION_STATUSES } from "../../tasks/services/familyLoopRules.js";
import { AGE_BANDS, DOMAINS } from "../../../shared/constants.js";
import { byHand, publicationBlock, mappingsFor } from "../services/publication.js";
import { dayOf, startOfDay, addDays } from "../../../shared/days.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { LEVELS, levelName } from "../services/contentLevels.js";

export const date = z.iso.date().refine((v) => Number(v.slice(0, 4)) >= 100 && v < "9999-12-31");
export const today = () => dayOf(new Date(), settings.timeZone);
export async function schedule(req, res) {
  const input = z.object({ publishDate: date }).strict().safeParse(req.body);
  if (!input.success || input.data.publishDate < today())
    throw new AppError(400, "Choose today or later");
  const { publishDate } = input.data;
  await Content.db.transaction(async (session) => {
    const item = await Content.findOneAndUpdate(
      { _id: req.params.id, status: "approved" },
      { $set: { publishDate } },
      { session },
    );
    if (!item) throw new AppError(409, "Only approved content can be scheduled");
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: item._id },
      meta: { field: "publishDate", reason: publishDate },
      session,
    });
  });
  res.json({ publishDate, timeZone: settings.timeZone });
}
// What contentProblems reads to say why content cannot go out: without these, a story's video or a
// task's text looked missing and complete content showed "Check competency mappings".
const PUBLISH_CHECK =
  "taskText arabic.title arabic.taskText taskDate taskDates starter faith manners mission video.status material.format outcomes";

export async function publicationQueue(req, res) {
  const rows = await Content.find({ status: { $in: ["approved", "published", "rejected"] } })
    .select(
      "code title description type domain level levels ageBand ageBands status competencies approvedAt createdBy reviewedBy reviewRequired pillars publishDate publishedAt publishedBy version hidden rejection updatedAt " +
        PUBLISH_CHECK,
    )
    .sort({ updatedAt: -1, _id: -1 })
    .populate("publishedBy", "name")
    .populate("createdBy", "name")
    .populate("rejection.by", "name")
    .lean();
  const map = await mappingsFor(rows);
  const day = today();
  res.set("Cache-Control", "no-store").json({
    today: day,
    refreshAfterMs: Math.max(
      0,
      startOfDay(addDays(day, 1), settings.timeZone).getTime() - Date.now(),
    ),
    timeZone: settings.timeZone,
    items: rows.map((item) => {
      const {
        _id,
        title,
        description,
        type,
        domain,
        ageBand,
        level,
        publishDate,
        publishedAt,
        publishedBy,
        version,
      } = item;
      const live = item.status === "published";
      const declined = item.status === "rejected";
      // Why approved content cannot go out yet: shown with it, it is still ready. Its day does not
      // stop the reviewer, who may publish it before then or without one.
      const block = live || declined ? null : byHand(publicationBlock(item, map));
      return {
        id: _id,
        code: item.code ?? null,
        ageBands: bandsOf(item),
        levels: levelsOf(item),
        author: item.createdBy?.name ?? null,
        active: !item.hidden,
        reasons: declined ? (item.rejection?.notes ?? []) : [],
        declinedBy: declined ? (item.rejection?.by?.name ?? null) : null,
        declinedAt: declined ? (item.rejection?.at ?? null) : null,
        title,
        description,
        type,
        domain,
        ageBand,
        level,
        version,
        publishDate,
        publishedAt,
        publisher: publishedBy?.name,
        block,
        state: live ? "published" : declined ? "declined" : "ready",
        codes: item.competencies.map((id) => map.get(String(id))?.code).filter(Boolean),
      };
    }),
  });
}
/** How many children got each piece of content: its lineage's lessons or stories played, or tasks given. */
async function usedBy(live) {
  const roots = live.map((item) => String(item.rootId ?? item._id));
  const versions = await Content.find({
    $or: [{ _id: { $in: roots } }, { rootId: { $in: roots } }],
  })
    .select("rootId")
    .lean();
  const rootOf = new Map(versions.map((v) => [String(v._id), String(v.rootId ?? v._id)]));
  const [played, given] = await Promise.all([
    Progress.aggregate([
      { $match: { contentId: { $in: versions.map((v) => v._id) } } },
      { $group: { _id: "$contentId", children: { $addToSet: "$childId" } } },
    ]),
    TaskAssignment.aggregate([
      { $match: { taskId: { $in: versions.map((v) => v._id) } } },
      { $group: { _id: "$taskId", children: { $addToSet: "$childId" } } },
    ]),
  ]);
  const children = new Map();
  for (const { _id, children: ids } of [...played, ...given]) {
    const root = rootOf.get(String(_id));
    if (!children.has(root)) children.set(root, new Set());
    for (const id of ids) children.get(root).add(String(id));
  }
  return (item) => children.get(String(item.rootId ?? item._id))?.size ?? 0;
}

const distinct = (list) => new Set(list).size === list.length;
const tagsInput = z.strictObject({
  ageBands: z.array(z.enum(AGE_BANDS)).min(1).max(AGE_BANDS.length).refine(distinct),
  levels: z
    .array(z.preprocess(levelName, z.enum(LEVELS)))
    .max(LEVELS.length)
    .refine(distinct)
    .default([]),
});

/**
 * PATCH /content/:id/tags: Taxonomy's pen. The reviewer changes a published piece's age band and
 * level, never its words or video (Mohammad, 2026-12-26). Tasks and stories may have several age
 * bands, and stories several levels; a task has no level. Each competency's rules must allow them.
 */
export async function setTags(req, res) {
  const input = tagsInput.safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error.issues);
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new AppError(404, "Content not found");
  const { ageBands, levels } = input.data;
  const item = await Content.findOne({ _id: { $eq: req.params.id }, status: "published" })
    .select("type competencies ageBand ageBands level levels")
    .lean();
  if (!item) throw new AppError(404, "Only published content can be changed here");
  const manyBands = item.type === "task" || item.type === "story";
  const wrong = (field, message) => invalidInput(res, [{ path: [field], message }]);
  if (!manyBands && ageBands.length > 1) return wrong("ageBands", "Choose one age band");
  if (item.type === "task" && levels.length) return wrong("levels", "A task has no level");
  if (item.type !== "task" && !levels.length) return wrong("levels", "Choose a level");
  if (item.type !== "story" && levels.length > 1) return wrong("levels", "Choose one level");
  const rules = await Competency.find({ _id: { $in: item.competencies ?? [] } })
    .select("ageBands levels")
    .lean();
  const allowed = rules.every(
    (rule) =>
      (!rule.ageBands?.length || ageBands.every((band) => rule.ageBands.includes(band))) &&
      (!rule.levels?.length || levels.every((level) => rule.levels.includes(level))),
  );
  if (!allowed) throw new AppError(409, "Its competency does not allow this age band or level");
  const set = {
    ageBand: ageBands[0],
    ...(levels.length && { level: levels[0] }),
  };
  const unset = {
    ...(ageBands.length > 1 ? {} : { ageBands: "" }),
    ...(levels.length > 1 ? {} : { levels: "" }),
  };
  if (ageBands.length > 1) set.ageBands = ageBands;
  if (levels.length > 1) set.levels = levels;
  await inTransaction(async (session) => {
    await Content.updateOne(
      { _id: item._id },
      { $set: set, ...(Object.keys(unset).length && { $unset: unset }) },
      { session, timestamps: false },
    );
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: item._id },
      meta: { field: "ageBands,levels", reason: "taxonomy" },
      session,
    });
  });
  publishedContentCache.clear();
  res.json({ status: "success", ageBands, levels });
}

/** PATCH /content/:id/visibility: Taxonomy's switch. Deactivated content stays published, hidden from children. */
export async function setVisibility(req, res) {
  const input = z.strictObject({ active: z.boolean() }).safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error.issues);
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new AppError(404, "Content not found");
  const { active } = input.data;
  await inTransaction(async (session) => {
    const item = await Content.findOne({ _id: { $eq: req.params.id }, status: "published" })
      .select("rootId")
      .session(session);
    if (!item) throw new AppError(404, "Only published content can be activated or deactivated");
    await Content.updateMany(
      lineageFilter(item.rootId ?? item._id),
      { $set: { hidden: !active } },
      { session, timestamps: false },
    );
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: item._id },
      meta: { field: "hidden", reason: active ? "activated" : "deactivated" },
      session,
    });
  });
  publishedContentCache.clear();
  res.json({ status: "success", active });
}

export async function taxonomy(req, res) {
  const live = await Content.find({ status: "published" })
    .select(
      "rootId code title arabic.title type domain ageBand ageBands level levels hidden competencies",
    )
    .sort({ publishedAt: -1, _id: -1 })
    .lean();
  const used = await usedBy(live);
  const [entries, items] = await Promise.all([
    Competency.find().sort({ code: 1 }).lean(),
    Content.find().select("title competencies type level ageBand").lean(),
  ]);
  const links = new Map();
  for (const item of items)
    for (const key of new Set(item.competencies.map(String))) {
      if (!links.has(key)) links.set(key, []);
      links.get(key).push({
        id: item._id,
        title: item.title,
        type: item.type,
        level: item.level,
        ageBand: item.ageBand,
      });
    }
  res.json({
    domains: DOMAINS,
    ageBands: AGE_BANDS,
    levels: LEVELS,
    entries: entries.map((c) => ({ ...c, mapped: links.get(String(c._id)) ?? [] })),
    // Everything children can have now, newest first
    content: live.map((item) => ({
      id: item._id,
      code: item.code ?? null,
      title: { en: item.title, ar: item.arabic?.title ?? null },
      type: item.type,
      domain: item.domain ?? null,
      ageBands: bandsOf(item),
      level: item.level ?? null,
      levels: levelsOf(item),
      active: !item.hidden,
      used: used(item),
      competencies: (item.competencies ?? []).map(String),
    })),
  });
}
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
