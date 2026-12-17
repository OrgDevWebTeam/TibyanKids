import Content from "../Models/Content.js";
import Child from "../Models/Child.js";
import Progress from "../Models/Progress.js";
import FaithAttempt from "../Models/FaithAttempt.js";
import { activeChild } from "../utils/findMyChild.js";
import AppError from "../utils/AppError.js";
import { inTransaction } from "../utils/inTransaction.js";
import { rewardJustNow } from "../rewards/rewardService.js";
import { faithMaterial } from "../validations/contentMaterialValidation.js";

const mine = (child) => ({ childId: child._id, familyId: child.familyId });
const root = (item) => String(item.rootId ?? item._id);
const faithFilter = {
  type: "lesson",
  domain: "faith",
  reviewedBy: { $ne: null },
  approvedAt: { $ne: null },
  "material.format": "faith",
};
const published = (child) => ({ status: "published", ageBand: child.ageBand });
// Keep the code unique across lessons, even when authors reuse local question codes.
const codeFor = (lesson, q) => lesson._id + "_" + q.code;

// The Story planet opens only these. Counting the others would keep its ring from closing.
const opensOnStoryPlanet = (item) =>
  item.domain === "future_skills" && item.material?.format === "video";

// Count a published lineage once, including completion of an older edition.
async function catalog(child, faithOnly = false) {
  const [items, ids] = await Promise.all([
    Content.find({
      ...published(child),
      $or: faithOnly
        ? [faithFilter]
        : [faithFilter, { type: "lesson", domain: "character" }, { type: "story" }],
    })
      .select("rootId type domain material")
      .sort({ level: 1, createdAt: 1, _id: 1 })
      .lean(),
    Progress.distinct("contentId", { ...mine(child), status: "completed" }),
  ]);
  const finished = new Set(
    (
      await Content.find({ _id: { $in: ids } })
        .select("rootId")
        .lean()
    ).map(root),
  );
  const planets = { character: new Map(), story: new Map(), faith: new Map() };
  for (const item of items) {
    if (item.type === "story" && !opensOnStoryPlanet(item)) continue;
    const name = item.type === "story" ? "story" : item.domain;
    if (name === "faith" && !faithMaterial.safeParse(item.material).success) continue;
    planets[name].set(root(item), item);
  }
  return { planets, finished };
}

export async function getPlanets(req, res) {
  const { planets, finished } = await catalog(await activeChild(req));
  const progress = {};
  for (const [name, lessons] of Object.entries(planets)) {
    const completed = [...lessons.keys()].filter((id) => finished.has(id)).length;
    progress[name] = { completed, total: lessons.size };
  }
  res.json({ progress });
}

export async function getFaithLesson(req, res) {
  const child = await activeChild(req);
  const { planets, finished } = await catalog(child, true);
  const available = [...planets.faith.values()].filter((item) => !finished.has(root(item)));
  if (!available.length) return res.json({ lesson: null });
  // A new publication cannot move a child away from a lesson already opened.
  const selected =
    (await Child.findOneAndUpdate(
      {
        _id: child._id,
        status: "active",
        faithLessonId: { $nin: available.map((item) => item._id) },
      },
      { $set: { faithLessonId: available[0]._id } },
      { returnDocument: "after" },
    )
      .select("+faithLessonId")
      .lean()) ?? (await Child.findById(child._id).select("+faithLessonId").lean());
  const lesson = available.find((item) => item._id.equals(selected?.faithLessonId));
  if (!lesson) return res.json({ lesson: null });
  res.json({
    lesson: {
      id: lesson._id,
      title: lesson.material.title,
      questions: lesson.material.questions.map((q) => ({
        code: codeFor(lesson, q),
        prompt: q.prompt,
        audioUrl: q.audioUrl,
        choices: q.choices.map(({ code, label }) => ({ code, label, id: code, ...label })),
      })),
    },
  });
}

async function grade(child, code, { choice, clientAttemptId }, session) {
  const scope = mine(child);
  const existing = await FaithAttempt.findOne({
    ...scope,
    clientAttemptId: { $eq: String(clientAttemptId) },
  }).session(session);
  if (existing) {
    if (existing.code !== code || existing.choice !== choice)
      throw new AppError(409, "Attempt id already used");
    return { correct: existing.correct, duplicate: true };
  }
  const current = await Child.findOne({ _id: child._id, status: "active" })
    .select("+faithLessonId")
    .session(session);
  if (!current?.faithLessonId) throw new AppError(404, "Question not found");
  const lesson = await Content.findOne({
    ...published(child),
    ...faithFilter,
    _id: current.faithLessonId,
  })
    .session(session)
    .lean();
  const question = lesson?.material.questions.find((q) => codeFor(lesson, q) === code);
  if (!question) throw new AppError(404, "Question not found");
  if (!question.choices.some((option) => option.code === choice))
    throw new AppError(400, "Unknown choice");
  const correct = question.answer === choice;
  const contentId = lesson._id;
  const progress =
    (await Progress.findOne({ ...scope, contentId }).session(session)) ??
    new Progress({ ...scope, contentId, faithLesson: true });
  if (progress.status === "completed") throw new AppError(409, "Lesson already completed");
  await FaithAttempt.create([{ ...scope, contentId, clientAttemptId, code, choice, correct }], {
    session,
  });
  const answered = await FaithAttempt.distinct("code", {
    ...scope,
    contentId,
    correct: true,
  }).session(session);
  progress.faithLesson = true;
  progress.lastStep = answered.length;
  progress.status =
    answered.length === lesson.material.questions.length ? "completed" : "in_progress";
  await progress.save({ session });
  return { correct, duplicate: false };
}

export async function answerFaith(req, res) {
  const child = await activeChild(req);
  const save = () => inTransaction((session) => grade(child, req.params.code, req.body, session));
  let outcome;
  try {
    outcome = await save();
  } catch (error) {
    // Concurrent first answers can race on the attempt or progress unique index.
    if (error.code !== 11000) throw error;
    outcome = await save();
  }
  const reward =
    outcome.duplicate || !outcome.correct
      ? { xp: 0 }
      : await rewardJustNow(child, "faith_question:" + req.params.code);
  res.json({ attempt: { correct: outcome.correct }, reward: { xp: reward?.xp ?? 0 } });
}
