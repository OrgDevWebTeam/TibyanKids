// The child's level (Osama's decisions, 17/12): one level for every planet, named like Qusai's
// checker levels: beginner, intermediate, advanced (src/features/content/services/contentLevels.js).
// - The placement tests set the first one: the lower of the Quran and Arabic levels, by name.
// - The level's tasks are what the admins set for it: the content admin's Quran plan of the level
//   (src/features/quran/services/quranPlan.js), its Arabic items (src/features/arabic/services/arabicOrder.js: letters, words, sentences), the
//   Faith and Character lessons and the stories published at the level for the child's age band.
// - The XP bar: its end is the XP of all those tasks, and each task adds its own XP when done
//   (an ayah 10, an Arabic item 5, a lesson 5 for each question, a story 15), so the bar is full
//   exactly when the level's tasks are done.
// - Moving up: the lessons and stories need nobody, but a teacher confirms the Quran and the Arabic
//   level-ups (Qusai's rule, src/features/quran/services/levelUp.js, src/features/arabic/services/arabicLevelUp.js). So once the bar is
//   full, the child moves up by itself as soon as the teacher has moved both tracks past the level.
//   A plan without level increase keeps the child on the level (src/features/billing/services/planLimits.js).
//   The parent confirms family tasks (an observation), never a level.
import { limitsOfFamily } from "../../billing/services/planLimits.js";
import Child from "../../children/models/Child.js";
import FaithAttempt from "../../content/models/FaithAttempt.js";
import QuranPlan from "../../quran/models/QuranPlan.js";
import { stageCodes } from "../../arabic/services/arabicOrder.js";
import { finishedItems } from "../../arabic/services/arabicLevelUp.js";
import { LEVELS, levelIndex } from "../../content/services/contentLevels.js";
import { PLANETS, catalog, codeFor, mine, root } from "../../content/services/planetCatalog.js";
import { finishedAyat } from "../../quran/services/levelUp.js";
import { planOf } from "../../quran/services/childPlan.js";
import { planAyat } from "../../quran/services/quranPlan.js";
import { REWARD_RULES } from "./rewardRules.js";
import { ARABIC_STAGE, assignedLevel, levelOf, startingLevel, trackLevel } from "./levelName.js";
import { tracksOf } from "./tracks.js";

export { assignedLevel, levelOf, startingLevel };

/** The domains whose lessons go by the child's level; stories do too, whatever their domain. */
export const LEVEL_DOMAINS = Object.freeze(["faith", "character", "future_skills"]);

/**
 * The XP one lesson or story gives and what the child earned of it. A story, and a lesson that is
 * only a video, gives its XP once finished; a lesson with questions gives each question's XP once
 * answered right, so the bar moves with every "+5".
 */
export function itemPoints(planet, item, { finished, rightCodes }) {
  const { POINTS } = REWARD_RULES;
  if (planet === "story" || !item.material) {
    return { xp: finished ? POINTS.activity : 0, xpNeeded: POINTS.activity };
  }
  const each = POINTS[PLANETS[planet].reward];
  const { questions } = item.material;
  const right = questions.filter((q) => rightCodes.has(codeFor(item, q))).length;
  return { xp: each * (finished ? questions.length : right), xpNeeded: each * questions.length };
}

/**
 * A track's part of the level: `required` tasks of `points` XP each. A track already past the level
 * has all of them done; one still below it, none. `finished` is read only at the level itself.
 */
export function trackPart(name, track, { required, points, finished }) {
  const done =
    track === null || levelIndex(track) < levelIndex(name)
      ? 0
      : levelIndex(track) > levelIndex(name)
        ? required
        : Math.min(finished, required);
  return { xp: done * points, xpNeeded: required * points, finished: done === required };
}

/**
 * The level's progress from its parts ({ xp, xpNeeded, finished }), each a task group. A level with
 * nothing to do yet is never complete: the child waits on it rather than skipping tasks to come.
 * `passed` says whether the teacher moved the Quran and Arabic tracks past the level.
 */
export function levelView(name, parts, { passed = true } = {}) {
  const completed = parts.filter((part) => part.finished).length;
  const xpNeeded = parts.reduce((sum, part) => sum + part.xpNeeded, 0);
  const complete = xpNeeded > 0 && completed === parts.length;
  const last = levelIndex(name) === LEVELS.length - 1;
  return {
    name,
    xp: parts.reduce((sum, part) => sum + part.xp, 0),
    xpNeeded,
    complete,
    // The bar is full, and the move now waits for the teacher's level-up
    waitingForTeacher: complete && !last && !passed,
    last,
  };
}

/** The Quran and Arabic parts of a level, read from the database. */
async function trackParts(child, name) {
  const { POINTS } = REWARD_RULES;
  const parts = [];
  const { quranLevel, arabicLevel } = await tracksOf(child);
  const quran = trackLevel(quranLevel);
  if (quran) {
    const ayat = planAyat(await QuranPlan.findOne({ level: name }).lean());
    parts.push(
      trackPart(name, quran, {
        required: ayat.length,
        points: POINTS.quran_ayah,
        finished: quran === name ? await finishedAyat(child, ayat) : 0,
      }),
    );
  }
  // The Arabic planet follows the child's level (arabicStage.js), so its items are counted even for
  // a child whose Arabic test alone gave a higher one
  if (trackLevel(arabicLevel)) {
    const stage = ARABIC_STAGE[name];
    parts.push(
      trackPart(name, name, {
        required: (await stageCodes(stage)).length,
        points: POINTS.arabic_item,
        finished: await finishedItems(child, stage),
      }),
    );
  }
  return parts;
}

/** The lessons and stories of a level, one part each, read from the database. */
async function lessonParts(child, name) {
  const { planets, finished } = await catalog(child, { level: name });
  const lessons = [...planets.faith.values(), ...planets.character.values()];
  const rightCodes = new Set(
    lessons.length
      ? await FaithAttempt.distinct("code", {
          ...mine(child),
          contentId: { $in: lessons.map((lesson) => lesson._id) },
          correct: true,
        })
      : [],
  );
  return Object.entries(planets).flatMap(([planet, found]) =>
    [...found.values()].map((item) => {
      const done = finished.has(root(item));
      return { ...itemPoints(planet, item, { finished: done, rightCodes }), finished: done };
    }),
  );
}

/**
 * Whether the teacher moved every placed track past the level. A child with no placed track has
 * nothing a teacher confirmed, so never moves up alone: the teacher sets the level (PATCH
 * /teacher/children/:childId/level). Mousa, 2026-12-27: only the teacher moves a child up.
 */
const tracksPast = async (child, name) => {
  const placed = Object.values(await tracksOf(child))
    .map(trackLevel)
    .filter((track) => track !== null);
  return placed.length > 0 && placed.every((track) => levelIndex(track) > levelIndex(name));
};

/**
 * How much the child finished of what the Quran and Arabic planets teach them, for the planets'
 * rings: the content admin's plan of the child's Quran level, and the Arabic items of their level.
 * What finishes an item here is what moves the child on, so all of it done is 100%.
 */
export async function trackCounts(child, name) {
  const ayat = planAyat(await planOf(child));
  const stage = ARABIC_STAGE[name];
  const [quran, arabic, codes] = await Promise.all([
    finishedAyat(child, ayat),
    finishedItems(child, stage),
    stageCodes(stage),
  ]);
  return {
    quran: { completed: quran, total: ayat.length },
    arabic: { completed: arabic, total: codes.length },
  };
}

async function readLevel(child, name) {
  const [tracks, lessons, passed] = await Promise.all([
    trackParts(child, name),
    lessonParts(child, name),
    tracksPast(child, name),
  ]);
  return levelView(name, [...tracks, ...lessons], { passed });
}

/**
 * The child's level now, with its XP bar. A finished level is left here, and saved, so the move up
 * happens whatever page the child opens next. `child.level` is updated in place. `from` is the
 * level before, when the child moved up during this call.
 */
export async function childLevel(child) {
  const before = levelOf(child);
  // A child placed before levels existed: the level from the tests is saved once, so a teacher's
  // later level-up on one track never moves it without its tasks
  let stored = assignedLevel(child);
  if (!child.level && stored) {
    await Child.updateOne(
      { _id: child._id, familyId: child.familyId, level: null },
      { $set: { level: before } },
    );
  }
  let name = before;
  let view = await readLevel(child, name);
  // At most one move for each level: a failed save reads the level again
  const mayMove = () => view.complete && !view.last && !view.waitingForTeacher;
  // A plan can keep the child on the level: the lessons are played again
  const { levelUp } = mayMove() ? await limitsOfFamily(child.familyId) : {};
  for (let moves = 0; levelUp && mayMove(); moves += 1) {
    if (moves >= LEVELS.length) break;
    const next = LEVELS[levelIndex(name) + 1];
    const saved = await Child.findOneAndUpdate(
      { _id: child._id, familyId: child.familyId, level: stored },
      { $set: { level: next, levelReachedAt: new Date() } },
      { returnDocument: "after" },
    )
      .select("level")
      .lean();
    const now =
      saved ??
      (await Child.findOne({ _id: child._id, familyId: child.familyId }).select("level").lean());
    if (!now?.level) break;
    stored = now.level;
    name = now.level;
    view = await readLevel(child, name);
  }
  child.level = stored;
  return { ...view, ...(name !== before ? { from: before } : {}) };
}

/**
 * After a placement test: the first level from the tests, while the child has not moved up yet.
 * A child who already moved up keeps the level they reached.
 */
export async function setStartingLevel(childId) {
  const child = await Child.findById(childId)
    .select("quranLevel arabicLevel levelReachedAt")
    .lean();
  const level = child && startingLevel(child);
  if (!level || child.levelReachedAt) return;
  await Child.updateOne({ _id: childId, levelReachedAt: null }, { $set: { level } });
}
