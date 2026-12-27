// What a child did on the planets, read as evidence for the Growth Map. EvidenceEvent needs a
// competency on the content, and most planet work has none: a letter heard, a question answered, a
// lesson finished or a home task seen would never show. This reads those records as they are, in the
// shape the growth rules take, so nothing is saved twice and earlier work counts too.
//
// Quran is left out: it has its own progress page, and its findings map to competencies
// (docs/ai/quran-growth-mapping.md).
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import Assessment from "../../placement/models/Assessment.js";
import Content from "../../content/models/Content.js";
import EvidenceEvent from "../models/EvidenceEvent.js";
import FaithAttempt from "../../content/models/FaithAttempt.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import Progress from "../models/Progress.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { OBSERVATION_RESULT } from "../../tasks/services/familyLoopRules.js";
import { GROWTH_RULES, resultForActivityScore, resultForAssessmentLevel } from "./growthRules.js";

export const PRACTICE_DOMAINS = ["faith", "arabic", "character", "future_skills"];

/** The result of one Arabic step, or null when it says nothing about the child. */
export function arabicResult(attempt) {
  // The teacher's decision wins over the AI's
  if (attempt.teacherDecision === "poor_audio") return null;
  if (attempt.teacherDecision === "accepted") return "met";
  if (attempt.teacherDecision === "error") return "not_met";
  // Nobody could judge the reading: that is never the child's mistake
  if (attempt.unclear || attempt.aiFailure || attempt.result?.decision === "uncertain") return null;
  // A letter is seen and heard, so only taking part is proven
  if (attempt.stage === "letters") return "partly_met";
  return attempt.correct ? "met" : "not_met";
}

/** The child's planet work up to now, oldest first: { domain, sourceType, weight, result, occurredAt }. */
export async function planetPractice(child, now = new Date()) {
  const scope = { childId: child._id, familyId: child.familyId };
  const [arabic, answers, lessons, assessments, observations, counted] = await Promise.all([
    ArabicAttempt.find(scope)
      .select("stage correct result.decision unclear aiFailure teacherDecision createdAt")
      .lean(),
    FaithAttempt.find(scope).select("contentId planet correct createdAt").lean(),
    Progress.find({ ...scope, status: "completed" })
      .select("contentId score completedAt")
      .lean(),
    Assessment.find({ ...scope, status: "completed", domain: { $in: PRACTICE_DOMAINS } })
      .select("domain level completedAt")
      .lean(),
    ParentObservation.find({ ...scope, status: { $in: Object.keys(OBSERVATION_RESULT) } })
      .select("assignmentId status createdAt")
      .lean(),
    // Already evidence of a competency: not counted a second time
    EvidenceEvent.distinct("sourceId", { childId: child._id }),
  ]);

  const assignments = await TaskAssignment.find({
    _id: { $in: observations.map((item) => item.assignmentId) },
  })
    .select("taskId")
    .lean();
  const taskOf = new Map(assignments.map((item) => [String(item._id), String(item.taskId)]));
  const contents = await Content.find({
    _id: { $in: [...lessons.map((item) => item.contentId), ...taskOf.values()] },
  })
    .select("domain")
    .lean();
  const domainOf = new Map(contents.map((item) => [String(item._id), item.domain]));

  const skip = new Set(counted.map(String));
  // A lesson whose answers count is not counted again for being finished
  const answered = new Set(answers.map((item) => String(item.contentId)));

  const events = [];
  const add = (source, domain, sourceType, result, occurredAt) => {
    if (!result || !PRACTICE_DOMAINS.includes(domain) || skip.has(String(source._id))) return;
    if (!occurredAt || occurredAt > now) return;
    const weight = GROWTH_RULES.SOURCE_WEIGHT[sourceType];
    events.push({ domain, sourceType, weight, result, occurredAt });
  };

  for (const item of arabic) add(item, "arabic", "activity", arabicResult(item), item.createdAt);
  for (const item of answers) {
    const result = item.correct ? "met" : "not_met";
    // Answers from before the Character planet have no planet: they are Faith's
    add(item, item.planet ?? "faith", "activity", result, item.createdAt);
  }
  for (const item of lessons) {
    const content = String(item.contentId);
    if (answered.has(content)) continue;
    const result = resultForActivityScore(item.score);
    add(item, domainOf.get(content), "activity", result, item.completedAt);
  }
  for (const item of assessments) {
    const result = resultForAssessmentLevel(item.level);
    add(item, item.domain, "assessment", result, item.completedAt);
  }
  for (const item of observations) {
    const domain = domainOf.get(taskOf.get(String(item.assignmentId)));
    add(item, domain, "observation", OBSERVATION_RESULT[item.status], item.createdAt);
  }
  return events.sort((a, b) => a.occurredAt - b.occurredAt);
}
