import { z } from "zod";
import Content from "../models/Content.js";
import Competency from "../../progress/models/Competency.js";
import Progress from "../../progress/models/Progress.js";
import { bandsOf, levelsOf } from "../../tasks/services/contentLinking.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { publishedContentCache } from "../../../shared/database/readCaches.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { AGE_BANDS, DOMAINS } from "../../../shared/constants.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { LEVELS, levelName } from "../services/contentLevels.js";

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
