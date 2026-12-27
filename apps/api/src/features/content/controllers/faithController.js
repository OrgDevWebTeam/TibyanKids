import Content from "../models/Content.js";
import Child from "../../children/models/Child.js";
import Competency from "../../progress/models/Competency.js";
import Progress from "../../progress/models/Progress.js";
import FaithAttempt from "../models/FaithAttempt.js";
import { activeChild } from "../../../shared/security/findMyChild.js";
import AppError from "../../../shared/AppError.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { assertPlanetOpen } from "../../progress/services/planetTime.js";
import { rewardJustNow } from "../../progress/services/rewardService.js";
import { childLevel, trackCounts } from "../../progress/services/childLevel.js";
import {
  PLANETS,
  catalog,
  codeFor,
  mine,
  published,
  root,
  videoOnly,
} from "../services/planetCatalog.js";

// The planets open only the lessons and stories of the child's level (src/features/progress/services/childLevel.js).

/**
 * What the child finished on each planet, of all the content admin set for their level (and, for the
 * lessons and stories, their age band), and the level with its XP bar.
 */
export async function getPlanets(req, res) {
  const child = await activeChild(req);
  const level = await childLevel(child);
  const { planets, finished } = await catalog(child, { level: level.name });
  const progress = await trackCounts(child, level.name);
  for (const [name, lessons] of Object.entries(planets)) {
    const completed = [...lessons.keys()].filter((id) => finished.has(id)).length;
    progress[name] = { completed, total: lessons.size };
  }
  res.json({ progress, level });
}

/** The value the lesson teaches ("Kindness"), from its first competency. */
async function valueOf(lesson) {
  const [first] = lesson.competencies ?? [];
  if (!first) return null;
  const competency = await Competency.findById(first).select("name").lean();
  return competency?.name ? { ar: competency.name.ar, en: competency.name.en } : null;
}

/** Every version of the lesson: finishing any of them finished it. */
const versionsOf = (lesson, session = null) =>
  Content.distinct("_id", {
    $or: [{ rootId: lesson.rootId ?? lesson._id }, { _id: lesson.rootId ?? lesson._id }],
  }).session(session);

/** The child's finished progress of the lesson, or null while it is new to them. */
const finishedBefore = async (child, lesson, session = null) =>
  Progress.findOne({
    ...mine(child),
    contentId: { $in: await versionsOf(lesson, session) },
    status: "completed",
  }).session(session);

/** Played again to its end, so the next one opens after it. It gives nothing a second time. */
const markReplayed = (progress, session = null) =>
  Progress.updateOne({ _id: progress._id }, { $set: { replayedAt: new Date() } }, { session });

/** The finished lessons, the one played longest ago first. */
async function toReplay(child, lessons) {
  const played = await Promise.all(
    lessons.map(async (lesson) => {
      const progress = await finishedBefore(child, lesson);
      return Number(progress?.replayedAt ?? progress?.completedAt ?? 0);
    }),
  );
  return lessons
    .map((lesson, index) => ({ lesson, at: played[index] }))
    .sort((a, b) => a.at - b.at)
    .map(({ lesson }) => lesson);
}

/**
 * The planet's next lesson. A published lesson stays until the content admin removes it: once the
 * child has finished them all, they play them again, in turn.
 */
const getLesson = (planet) =>
  async function (req, res) {
    const { pinned } = PLANETS[planet];
    const child = await activeChild(req);
    await assertPlanetOpen(child, planet);
    const { name } = await childLevel(child);
    const { planets, finished } = await catalog(child, { only: planet, level: name });
    const lessons = [...planets[planet].values()];
    if (!lessons.length) return res.json({ lesson: null });
    const fresh = lessons.filter((item) => !finished.has(root(item)));
    const available = fresh.length ? fresh : await toReplay(child, lessons);
    // A linked task's Start asks for its own lesson; anything the child cannot open is ignored
    const asked =
      lessons.find((item) => String(item._id) === String(req.query.open ?? "")) ??
      (fresh.length ? null : available[0]);
    if (asked) {
      await Child.updateOne(
        { _id: child._id, status: "active" },
        { $set: { [pinned]: asked._id } },
      );
    }
    // A new publication cannot move a child away from a lesson already opened.
    const selected =
      (await Child.findOneAndUpdate(
        {
          _id: child._id,
          status: "active",
          [pinned]: { $nin: (asked ? lessons : available).map((item) => item._id) },
        },
        { $set: { [pinned]: available[0]._id } },
        { returnDocument: "after" },
      )
        .select("+" + pinned)
        .lean()) ??
      (await Child.findById(child._id)
        .select("+" + pinned)
        .lean());
    const lesson = lessons.find((item) => item._id.equals(selected?.[pinned]));
    if (!lesson) return res.json({ lesson: null });
    // Answered right already, so another device goes on from there. Not in a lesson played again
    const right = new Set(
      finished.has(root(lesson))
        ? []
        : await FaithAttempt.distinct("code", {
            ...mine(child),
            contentId: lesson._id,
            correct: true,
          }),
    );
    res.json({
      lesson: {
        id: lesson._id,
        title: lesson.material?.title ?? {
          en: lesson.title,
          ar: lesson.arabic?.title ?? lesson.title,
        },
        value: await valueOf(lesson),
        // Played from GET /content/:id/media; it stops at each question that has an `at`
        video:
          lesson.video?.status === "ready"
            ? { durationSeconds: lesson.video.durationSeconds ?? null }
            : null,
        questions: (lesson.material?.questions ?? []).map((q) => ({
          ...(q.at === undefined ? {} : { at: q.at }),
          code: codeFor(lesson, q),
          answered: right.has(codeFor(lesson, q)),
          prompt: q.prompt,
          audioUrl: q.audioUrl,
          choices: q.choices.map(({ code, label }) => ({ code, label, id: code, ...label })),
        })),
      },
    });
  };

/** The question that ends the lesson: the video's come first, by their second, then the rest. */
const lastAsked = ({ material: { questions } }) =>
  questions.findLast((q) => q.at === undefined || q.at === null) ??
  questions.reduce((last, q) => (q.at >= last.at ? q : last));

async function grade(planet, child, code, { choice, clientAttemptId }, session) {
  const { filter, pinned } = PLANETS[planet];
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
    .select("+" + pinned)
    .session(session);
  if (!current?.[pinned]) throw new AppError(404, "Question not found");
  const lesson = await Content.findOne({
    ...published(child),
    ...filter,
    _id: current[pinned],
  })
    .session(session)
    .lean();
  const question = lesson?.material?.questions?.find((q) => codeFor(lesson, q) === code);
  if (!question) throw new AppError(404, "Question not found");
  if (!question.choices.some((option) => option.code === choice))
    throw new AppError(400, "Unknown choice");
  const correct = question.answer === choice;
  const contentId = lesson._id;
  // faithLesson marks a question lesson of either planet: its XP comes per question, not per lesson.
  const before = await finishedBefore(child, lesson, session);
  if (before) {
    // Only the answer: no evidence, XP or task a second time
    if (correct && question === lastAsked(lesson)) await markReplayed(before, session);
    return { correct, duplicate: true };
  }
  const progress =
    (await Progress.findOne({ ...scope, contentId }).session(session)) ??
    new Progress({ ...scope, contentId, faithLesson: true });
  await FaithAttempt.create(
    [{ ...scope, contentId, clientAttemptId, code, choice, correct, planet }],
    { session },
  );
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

const answer = (planet) =>
  async function (req, res) {
    const child = await activeChild(req);
    const save = () =>
      inTransaction((session) => grade(planet, child, req.params.code, req.body, session));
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
        : await rewardJustNow(child, PLANETS[planet].reward + ":" + req.params.code);
    res.json({ attempt: { correct: outcome.correct }, reward: { xp: reward?.xp ?? 0 } });
  };

/**
 * POST /children/:id/<planet>/lesson/complete: a lesson with only a video is finished once the child
 * watched it. A lesson with questions finishes with its last right answer instead.
 */
const complete = (planet) =>
  async function (req, res) {
    const child = await activeChild(req);
    const lesson = await Content.findOne({
      ...published(child),
      ...PLANETS[planet].filter,
      _id: { $eq: req.body.lessonId },
    }).lean();
    if (!lesson || !videoOnly(lesson)) throw new AppError(404, "Lesson not found");
    const of = { ...mine(child), contentId: lesson._id };
    const before = await finishedBefore(child, lesson);
    if (before) await markReplayed(before);
    // Finished in an earlier version: nothing more to give
    if (before && !before.contentId.equals(lesson._id)) {
      return res.json({ status: "success", reward: { xp: 0 } });
    }
    try {
      const progress = (await Progress.findOne(of)) ?? new Progress(of);
      if (progress.status !== "completed") {
        progress.status = "completed";
        await progress.save();
      }
    } catch (error) {
      // The same lesson finished twice at once: the first one was saved
      if (error.code !== 11000) throw error;
    }
    const progress = await Progress.findOne(of).select("_id").lean();
    const reward = await rewardJustNow(child, "activity:" + progress._id);
    res.json({ status: "success", reward: { xp: reward?.xp ?? 0 } });
  };

export const completeFaith = complete("faith");
export const completeCharacter = complete("character");
export const getFaithLesson = getLesson("faith");
export const answerFaith = answer("faith");
export const getCharacterLesson = getLesson("character");
export const answerCharacter = answer("character");
