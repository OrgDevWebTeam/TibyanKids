// What the Faith, Character and Story planets open: the published lessons and stories of the
// child's age band and level (Content.level), and which of them the child finished. The level rules
// are in src/learner/childLevel.js.
import Content from "../Models/Content.js";
import Progress from "../Models/Progress.js";
import { characterMaterial, faithMaterial } from "../validations/contentMaterialValidation.js";

// The Faith and Character planets play the same kind of lesson: questions with choices and one
// answer each. Faith lessons also need a reviewer's approval (the Quran and Islamic content rule).
export const PLANETS = {
  faith: {
    filter: {
      type: "lesson",
      domain: "faith",
      reviewedBy: { $ne: null },
      approvedAt: { $ne: null },
      "material.format": "faith",
    },
    material: faithMaterial,
    pinned: "faithLessonId",
    reward: "faith_question",
  },
  character: {
    filter: { type: "lesson", domain: "character", "material.format": "character" },
    material: characterMaterial,
    pinned: "characterLessonId",
    reward: "character_question",
  },
};

export const mine = (child) => ({ childId: child._id, familyId: child.familyId });
export const root = (item) => String(item.rootId ?? item._id);
// Keep the code unique across lessons, even when authors reuse local question codes.
export const codeFor = (lesson, q) => lesson._id + "_" + q.code;

/** Published for the child's age band, and at `level` when one is given. */
export const published = (child, level) => ({
  status: "published",
  ageBand: child.ageBand,
  ...(level ? { level } : {}),
});

// The Story planet opens only these. Counting the others would keep its ring from closing.
const opensOnStoryPlanet = (item) =>
  item.domain === "future_skills" && item.material?.format === "video";

/**
 * Each planet's items at the level (a Map: lineage to item), and the lineages the child finished.
 * A published lineage counts once, and the completion of an older edition counts too.
 */
export async function catalog(child, { only, level } = {}) {
  const [items, ids] = await Promise.all([
    Content.find({
      ...published(child, level),
      $or: only
        ? [PLANETS[only].filter]
        : [PLANETS.faith.filter, PLANETS.character.filter, { type: "story" }],
    })
      .select("rootId type domain level material competencies")
      .sort({ createdAt: 1, _id: 1 })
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
    if (PLANETS[name] && !PLANETS[name].material.safeParse(item.material).success) continue;
    planets[name].set(root(item), item);
  }
  return { planets, finished };
}
