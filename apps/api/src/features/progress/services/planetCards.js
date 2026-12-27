// The two lines of each card of Child growth (Figma "Parent Dashboard", section 3): a sentence on
// where the child is, and what they did ("12 reading sessions · 3 new letters"). Only from records.
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import Content from "../../content/models/Content.js";
import FaithAttempt from "../../content/models/FaithAttempt.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import Progress from "../models/Progress.js";
import QuranSession from "../../quran/models/QuranSession.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { findItem } from "../../arabic/services/arabicItems.js";
import { TIME_RULES } from "./learningTimeRules.js";
import { OBSERVATION_RESULT } from "../../tasks/services/familyLoopRules.js";

const SENTENCES = {
  character: {
    emerging: {
      en: "Good choices are just starting to show.",
      ar: "بدأت الاختيارات الحسنة تظهر.",
    },
    growing: {
      en: "Good manners are showing at home.",
      ar: "الأخلاق الحسنة تظهر في البيت.",
    },
    strong: {
      en: "Good manners show up in daily choices.",
      ar: "الأخلاق الحسنة تظهر في الاختيارات اليومية.",
    },
  },
  arabic: {
    emerging: { en: "The first letters are on their way.", ar: "الحروف الأولى في الطريق." },
    growing: {
      en: "Letters and words are taking shape.",
      ar: "الحروف والكلمات تتضح شيئًا فشيئًا.",
    },
    strong: { en: "Most letters and words come out right.", ar: "معظم الحروف والكلمات صحيحة." },
  },
  future_skills: {
    emerging: { en: "The first stories have begun.", ar: "بدأت القصص الأولى." },
    growing: { en: "Stories are off to a good start.", ar: "بداية جيدة مع القصص." },
    strong: { en: "Stories are now a habit.", ar: "القصص صارت عادة." },
  },
  faith: {
    emerging: { en: "The first Faith lessons have begun.", ar: "بدأت دروس الإيمان الأولى." },
    growing: { en: "Faith lessons are taking root.", ar: "دروس الإيمان تترسخ." },
    strong: { en: "Faith lessons are well understood.", ar: "دروس الإيمان مفهومة جيدًا." },
  },
};

/** The level in one word. */
const stageOf = (level) => (level <= 1 ? "emerging" : level <= 3 ? "growing" : "strong");

/** The letters whose sound the child last picked wrong, the latest two. */
function wobblyLetters(attempts) {
  const latest = new Map();
  for (const item of attempts) {
    const code = /^Q-HEAR-(.+)$/.exec(item.itemCode)?.[1];
    if (code) latest.set(code, item);
  }
  return [...latest]
    .filter(([, item]) => !item.correct)
    .sort(([, a], [, b]) => b.createdAt - a.createdAt)
    .slice(0, 2)
    .flatMap(([code]) => findItem("letters", `L-${code}`)?.letter ?? []);
}

/** The sentence of a domain, or null before it has a level. */
function sentence(domain, level, letters) {
  if (level === null || !SENTENCES[domain]) return null;
  if (domain === "arabic" && letters.length > 0) {
    return {
      en: `Hearing ${letters.join(" and ")} still wobbles.`,
      ar: `ما زال سماع ${letters.join(" و")} يحتاج إلى تدريب.`,
    };
  }
  return SENTENCES[domain][stageOf(level)];
}

/** For each domain of the page: `counts`, and `summary(level)`. */
export async function planetCards(child) {
  const scope = { childId: child._id, familyId: child.familyId };
  const [arabic, decisions, finished, observations, quranSessions] = await Promise.all([
    ArabicAttempt.find(scope)
      .sort({ createdAt: 1 })
      .select("stage itemCode correct createdAt")
      .lean(),
    FaithAttempt.distinct("code", { ...scope, planet: "character" }),
    Progress.find({ ...scope, status: "completed" })
      .select("contentId")
      .lean(),
    ParentObservation.find({ ...scope, status: { $in: Object.keys(OBSERVATION_RESULT) } })
      .select("assignmentId")
      .lean(),
    QuranSession.countDocuments(scope),
  ]);
  const assignments = await TaskAssignment.find({
    _id: { $in: observations.map((item) => item.assignmentId) },
  })
    .select("taskId")
    .lean();
  const contents = await Content.find({
    _id: { $in: [...finished, ...assignments].map((item) => item.contentId ?? item.taskId) },
  })
    .select("type domain")
    .lean();
  const contentOf = new Map(contents.map((item) => [String(item._id), item]));
  const tasksOf = (domain) =>
    assignments.filter((item) => contentOf.get(String(item.taskId))?.domain === domain).length;
  const stories = finished.filter(
    (item) => contentOf.get(String(item.contentId))?.type === "story",
  ).length;

  const gap = TIME_RULES.GAP_MINUTES * 60 * 1000;
  const sittings = arabic.filter(
    (item, index) => index === 0 || item.createdAt - arabic[index - 1].createdAt > gap,
  ).length;
  const letters = new Set(
    arabic.filter((item) => item.stage === "letters").map((item) => item.itemCode),
  ).size;
  const wobbly = wobblyLetters(arabic);

  const counts = {
    character: { observations: tasksOf("character"), storyDecisions: decisions.length },
    arabic: { readingSessions: sittings, newLetters: letters },
    // A story ends with its decision challenge, and its project is the mission done at home
    future_skills: { challenges: stories, projects: tasksOf("future_skills") },
    faith: { routines: tasksOf("faith"), quranSessions },
  };
  return {
    counts: (domain) => counts[domain] ?? null,
    summary: (domain, level) => sentence(domain, level, wobbly),
  };
}
