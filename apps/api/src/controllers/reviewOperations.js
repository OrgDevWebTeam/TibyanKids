import { settings } from "../config/platformSettings.js";
import { z } from "zod";
import Content from "../Models/Content.js";
import Competency from "../Models/Competency.js";
import ParentObservation from "../Models/ParentObservation.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import { OBSERVATION_STATUSES } from "../tasks/familyLoopRules.js";
import { AGE_BANDS, DOMAINS } from "../constants/index.js";
import { publicationBlock, mappingsFor } from "../content/publication.js";
import { dayOf, startOfDay, addDays } from "../summaries/days.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { LEVELS, levelName } from "../content/contentLevels.js";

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
export async function publicationQueue(req, res) {
  const rows = await Content.find({ status: { $in: ["approved", "published"] } })
    .select(
      "title description type domain level ageBand status competencies approvedAt createdBy reviewedBy reviewRequired pillars publishDate publishedAt publishedBy version",
    )
    .sort({ approvedAt: -1, _id: -1 })
    .populate("publishedBy", "name")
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
      const block = live ? null : publicationBlock(item, map);
      return {
        id: _id,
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
        state: live ? "published" : block ? "blocked" : "ready",
        codes: item.competencies.map((id) => map.get(String(id))?.code).filter(Boolean),
      };
    }),
  });
}
export async function taxonomy(req, res) {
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
    entries: entries.map((c) => ({ ...c, mapped: links.get(String(c._id)) ?? [] })),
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
export async function missions(req, res) {
  const parsed = query.safeParse(req.query);
  if (!parsed.success) throw new AppError(400, "Invalid filters");
  const { from, to, q, domain, level, competency, sort, order } = parsed.data;
  if (from && to && from > to) throw new AppError(400, "Invalid range");
  const period = {
    ...(from && { $gte: startOfDay(from, settings.timeZone) }),
    ...(to && { $lt: startOfDay(addDays(to, 1), settings.timeZone) }),
  };
  const tasks = await Content.find({
    type: "task",
    ...(domain && { domain }),
    ...(level && { level }),
    ...(competency && { competencies: competency }),
  })
    .select("title domain level competencies")
    .lean();
  const matches = tasks.filter(
    (t) => !q || [t.title, String(t._id)].some((v) => v.toLowerCase().includes(q.toLowerCase())),
  );
  const counts = await ParentObservation.aggregate([
    {
      $match: {
        status: { $in: OBSERVATION_STATUSES },
        ...(from || to ? { createdAt: period } : {}),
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
        "assignment.taskId": { $in: matches.map((t) => t._id) },
        $expr: {
          $and: [
            { $eq: ["$assignment.familyId", "$familyId"] },
            { $eq: ["$assignment.childId", "$childId"] },
          ],
        },
      },
    },
    {
      $group: {
        _id: "$assignment.taskId",
        total: { $sum: 1 },
        ...Object.fromEntries(
          OBSERVATION_STATUSES.map((k) => [
            k,
            { $sum: { $cond: [{ $eq: ["$status", k] }, 1, 0] } },
          ]),
        ),
      },
    },
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c]));
  const options = await Competency.find().select("code name").sort({ code: 1 }).lean();
  const names = new Map(options.map((c) => [String(c._id), c.code]));
  const items = matches.map((t) => {
    const row = byId.get(String(t._id));
    const total = row?.total ?? 0;
    const outcomes = Object.fromEntries(
      OBSERVATION_STATUSES.map((k) => [
        k,
        { count: row?.[k] ?? 0, percent: total ? (100 * row[k]) / total : null },
      ]),
    );
    return {
      id: t._id,
      title: t.title,
      domain: t.domain,
      level: t.level,
      codes: t.competencies.map((id) => names.get(String(id))).filter(Boolean),
      total,
      outcomes,
    };
  });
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
