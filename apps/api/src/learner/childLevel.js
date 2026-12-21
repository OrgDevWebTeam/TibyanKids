// The child's level (Osama's decisions, 17/12): one level for every planet, named like Qusai's
// checker levels: beginner, intermediate, advanced (src/content/contentLevels.js).
// - The placement tests set the first one: the lower of the Quran and Arabic levels, by name.
// - The level's tasks are what the admins set for it: the content admin's Quran plan of the level
//   (src/quran/quranPlan.js), its Arabic plan (src/arabic/arabicPlan.js: letters, words, sentences), the
//   Faith and Character lessons and the stories published at the level for the child's age band.
// - The XP bar: its end is the XP of all those tasks, and each task adds its own XP when done
//   (an ayah 10, an Arabic item 5, a lesson 5 for each question, a story 15), so the bar is full
//   exactly when the level's tasks are done.
// - Moving up: the lessons and stories need nobody, but a teacher confirms the Quran and the Arabic
//   level-ups (Qusai's rule, src/quran/levelUp.js, src/arabic/arabicLevelUp.js). So once the bar is
//   full, the child moves up by itself as soon as the teacher has moved both tracks past the level.
//   The parent confirms family tasks (an observation), never a level.
import Child from "../Models/Child.js";
import FaithAttempt from "../Models/FaithAttempt.js";
import QuranPlan from "../Models/QuranPlan.js";
import { stageCodes } from "../arabic/arabicPlan.js";
import { finishedItems } from "../arabic/arabicLevelUp.js";
import { LEVELS, levelIndex } from "../content/contentLevels.js";
import { PLANETS, catalog, codeFor, mine, root } from "../planets/planetCatalog.js";
import { finishedAyat } from "../quran/levelUp.js";
import { planAyat, recitationLevelFor } from "../quran/quranPlan.js";
import { REWARD_RULES } from "../rewards/rewardRules.js";

/** The domains whose lessons go by the child's level; stories do too, whatever their domain. */
export const LEVEL_DOMAINS = Object.freeze(["faith", "character", "future_skills"]);

/** The Arabic stage of each level. */
export const ARABIC_STAGE = Object.freeze({
  beginner: "letters",
  intermediate: "words",
  advanced: "sentences",
});

/** A track's level (0 to 5) by name, or null before its placement test. */
const trackLevel = (level) => (Number.isInteger(level) ? recitationLevelFor(level) : null);

/** The first level from the placement tests, or null before either test. */
export function startingLevel({ quranLevel, arabicLevel }) {
  const placed = [quranLevel, arabicLevel].map(trackLevel).filter(Boolean);
  if (!placed.length) return null;
  return LEVELS[Math.min(...placed.map(levelIndex))];
}

/** The level the child is at: the saved one, or the first one from the tests. */
export const assignedLevel = (child) => child.level ?? startingLevel(child);

// Beginner content remains available before placement without assigning it on a read.
export const levelOf = (child) => assignedLevel(child) ?? LEVELS[0];

/**
 * The XP one lesson or story gives and what the child earned of it. A story gives its XP once
 * finished; a lesson gives each question's XP once answered right, so the bar moves with every "+5".
 */
export function itemPoints(planet, item, { finished, rightCodes }) {
  const { POINTS } = REWARD_RULES;
  if (planet === "story") {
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
  const quran = trackLevel(child.quranLevel);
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
  const arabic = trackLevel(child.arabicLevel);
  if (arabic) {
    const stage = ARABIC_STAGE[name];
    parts.push(
      trackPart(name, arabic, {
        required: (await stageCodes(stage)).length,
        points: POINTS.arabic_item,
        finished: arabic === name ? await finishedItems(child, stage) : 0,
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

/** Whether the teacher moved every placed track past the level. */
const tracksPast = (child, name) =>
  [child.quranLevel, child.arabicLevel]
    .map(trackLevel)
    .every((track) => track === null || levelIndex(track) > levelIndex(name));

async function readLevel(child, name) {
  const [tracks, lessons] = await Promise.all([trackParts(child, name), lessonParts(child, name)]);
  return levelView(name, [...tracks, ...lessons], { passed: tracksPast(child, name) });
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
  for (let moves = 0; view.complete && !view.last && !view.waitingForTeacher; moves += 1) {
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
