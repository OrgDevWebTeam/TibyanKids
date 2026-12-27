import { storyParticipation } from "../services/storyParticipation.js";
import Child from "../../children/models/Child.js";
import Competency from "../models/Competency.js";
import EvidenceEvent, { EVIDENCE_SOURCES } from "../models/EvidenceEvent.js";
import GrowthState from "../models/GrowthState.js";
import { DOMAINS } from "../../../shared/constants.js";
import { chooseNextGoal, summarizeWithPractice } from "../services/growthRules.js";
import AppError from "../../../shared/AppError.js";
import { auditIfOtherFamily } from "../../../shared/security/auditCrossFamily.js";
import { getGrowthHistory } from "../services/growthHistory.js";
import { planetCards } from "../services/planetCards.js";
import { planetMinutes, timeNarrative } from "../services/planetMinutes.js";
import { planetPractice } from "../services/planetPractice.js";
import { growthQuerySchema } from "../validation/growthValidation.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { dayOf } from "../../../shared/days.js";

// API-004 / FR-GRW-003: the Growth Map of one child, for the child's parent.
// All five domains are always listed. A domain with no evidence says "not_assessed" and has no
// level, which is not the same as a low level (FR-GRW-001).
/** One sentence on where the child stands in a domain, or null before anything is assessed. */
function domainSummary({ status, assessedCompetencies, totalCompetencies, level }) {
  if (status !== "assessed") return null;
  return {
    en: `${assessedCompetencies} of ${totalCompetencies} skills assessed so far, at level ${level} of 5.`,
    ar: `قُيّمت ${assessedCompetencies} من ${totalCompetencies} مهارات حتى الآن، والمستوى ${level} من 5.`,
  };
}

/** How many pieces of evidence came from each source, by domain. */
async function evidenceBySource(childId, practice) {
  const rows = await EvidenceEvent.aggregate([
    { $match: { childId } },
    { $group: { _id: { domain: "$domain", source: "$sourceType" }, count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map(({ _id, count }) => [`${_id.domain} ${_id.source}`, count]));
  for (const { domain, sourceType } of practice) {
    const key = `${domain} ${sourceType}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (domain) =>
    Object.fromEntries(
      EVIDENCE_SOURCES.map((source) => [source, counts.get(`${domain} ${source}`) ?? 0]),
    );
}

/** One competency, and how far the child is with it. */
function showCompetency({ _id, code, name }, state) {
  return {
    id: _id,
    code,
    name,
    status: state?.status ?? "not_assessed",
    level: state?.level ?? null,
    confidence: state?.confidence ?? null,
    evidenceCount: state?.evidenceCount ?? 0,
  };
}

/** One planet: how far the child is, the next goal and every competency. */
function showDomain(domain, { competencies, stateById, practice, cards }) {
  const stateOf = (competency) => stateById.get(String(competency._id));
  const inDomain = competencies.filter((c) => c.domain === domain);
  const goalId = inDomain.length > 0 ? chooseNextGoal(inDomain, stateById) : null;
  const goal = goalId ? inDomain.find((c) => String(c._id) === String(goalId)) : null;
  const state = summarizeWithPractice(
    inDomain,
    inDomain.map(stateOf).filter(Boolean),
    practice.filter((item) => item.domain === domain),
  );
  return {
    domain,
    ...state,
    summary: cards.summary(domain, state.level) ?? domainSummary(state),
    counts: cards.counts(domain),
    nextGoal: goal ? { id: goal._id, code: goal.code, name: goal.name } : null,
    competencies: inDomain.map((c) => showCompetency(c, stateOf(c))),
  };
}

export async function getGrowth(req, res) {
  const parsed = growthQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message);
  }

  const options = parsed.data;
  const now = new Date();
  const today = dayOf(now, settings.timeZone);

  if (options.to && options.to > today) {
    throw new AppError(400, "Date range cannot include future dates");
  }
  const child = await Child.findOwned(req.params.id, req.family._id).where("status").ne("archived");

  if (!child) {
    await auditIfOtherFamily(req, req.params.id);
    throw new AppError(404, "Child not found");
  }

  const [practice, minutes, cards] = await Promise.all([
    planetPractice(child, now),
    planetMinutes(child),
    planetCards(child),
  ]);
  const [competencies, states, recent, sourcesOf] = await Promise.all([
    Competency.find({ active: true }).sort({ domain: 1, code: 1 }).lean(),
    GrowthState.find({ childId: child._id }).lean(),
    EvidenceEvent.find({ childId: child._id })
      .sort({ occurredAt: -1, _id: -1 })
      .limit(5)
      .select("competencyId domain sourceType result occurredAt")
      .lean(),
    evidenceBySource(child._id, practice),
  ]);

  const stateById = new Map(states.map((s) => [String(s.competencyId), s]));
  const domains = DOMAINS.map((domain) => ({
    ...showDomain(domain, { competencies, stateById, practice, cards }),
    evidenceBySource: sourcesOf(domain),
  }));

  const [{ createdOn, step, history }, stories] = await Promise.all([
    getGrowthHistory(child, competencies, practice, minutes, now, options),
    storyParticipation(child, now),
  ]);
  res.json({
    status: "success",
    childId: child._id,
    domains,
    period: options.period,
    step,
    createdOn,
    from: history[0]?.from ?? null,
    to: history.at(-1)?.to ?? null,
    history,
    narrative: timeNarrative(history, step, today),
    stories,
    recentEvidence: recent.map((e) => ({
      competencyId: e.competencyId,
      domain: e.domain,
      sourceType: e.sourceType,
      result: e.result,
      occurredAt: e.occurredAt,
    })),
  });
}
