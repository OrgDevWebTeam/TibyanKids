import { storyParticipation } from "../summaries/storyParticipation.js";
import Child from "../Models/Child.js";
import Competency from "../Models/Competency.js";
import EvidenceEvent, { EVIDENCE_SOURCES } from "../Models/EvidenceEvent.js";
import GrowthState from "../Models/GrowthState.js";
import { DOMAINS } from "../constants/index.js";
import { chooseNextGoal, summarizeDomain } from "../growth/growthRules.js";
import AppError from "../utils/AppError.js";
import { auditIfOtherFamily } from "../utils/auditCrossFamily.js";
import { getGrowthHistory } from "../growth/growthHistory.js";
import { growthQuerySchema } from "../validations/growthValidation.js";
import { settings } from "../config/platformSettings.js";
import { dayOf } from "../summaries/days.js";

// API-004 / FR-GRW-003: the Growth Map of one child, for the child's parent.
// All five domains are always listed. A domain with no evidence says "not_assessed" and has no
// level, which is not the same as a low level (FR-GRW-001).
function buildGrowthNarrative(history) {
  const first = history[0];
  const last = history.at(-1);

  const insufficient = {
    en: "Not enough evidence to identify a growth trend.",
    ar: "لا توجد أدلة كافية لتحديد اتجاه النمو.",
  };

  if (!first || !last || history.length < 2) {
    return insufficient;
  }

  const changes = [];

  for (const domain of last.domains) {
    const previous = first.domains.find((item) => item.domain === domain.domain);

    if (!previous || !Number.isFinite(previous.level) || !Number.isFinite(domain.level)) {
      continue;
    }

    changes.push(domain.level - previous.level);
  }

  if (changes.length === 0) {
    return insufficient;
  }

  const improved = changes.some((change) => change > 0);
  const declined = changes.some((change) => change < 0);

  if (improved && declined) {
    return {
      en: "Growth varied across learning domains during this period.",
      ar: "تفاوت النمو بين مجالات التعلم خلال هذه الفترة.",
    };
  }

  if (improved) {
    return {
      en: "Growth improved during the selected period.",
      ar: "شهد النمو تحسنًا خلال الفترة المحددة.",
    };
  }

  if (declined) {
    return {
      en: "Some growth levels decreased during the selected period.",
      ar: "انخفضت بعض مستويات النمو خلال الفترة المحددة.",
    };
  }

  return {
    en: "Growth levels remained steady during the selected period.",
    ar: "حافظت مستويات النمو على استقرارها خلال الفترة المحددة.",
  };
}
/** One sentence on where the child stands in a domain, or null before anything is assessed. */
function domainSummary({ status, assessedCompetencies, totalCompetencies, level }) {
  if (status !== "assessed") return null;
  return {
    en: `${assessedCompetencies} of ${totalCompetencies} skills assessed so far, at level ${level} of 5.`,
    ar: `قُيّمت ${assessedCompetencies} من ${totalCompetencies} مهارات حتى الآن، والمستوى ${level} من 5.`,
  };
}

/** How many pieces of evidence came from each source, by domain. */
async function evidenceBySource(childId) {
  const rows = await EvidenceEvent.aggregate([
    { $match: { childId } },
    { $group: { _id: { domain: "$domain", source: "$sourceType" }, count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map(({ _id, count }) => [`${_id.domain} ${_id.source}`, count]));
  return (domain) =>
    Object.fromEntries(
      EVIDENCE_SOURCES.map((source) => [source, counts.get(`${domain} ${source}`) ?? 0]),
    );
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

  const [competencies, states, recent, sourcesOf] = await Promise.all([
    Competency.find({ active: true }).sort({ domain: 1, code: 1 }).lean(),
    GrowthState.find({ childId: child._id }).lean(),
    EvidenceEvent.find({ childId: child._id })
      .sort({ occurredAt: -1, _id: -1 })
      .limit(5)
      .select("competencyId domain sourceType result occurredAt")
      .lean(),
    evidenceBySource(child._id),
  ]);

  const stateById = new Map(states.map((s) => [String(s.competencyId), s]));

  const domains = DOMAINS.map((domain) => {
    const inDomain = competencies.filter((c) => c.domain === domain);
    const domainStates = inDomain.map((c) => stateById.get(String(c._id))).filter(Boolean);

    const goalId = inDomain.length > 0 ? chooseNextGoal(inDomain, stateById) : null;
    const goal = goalId ? inDomain.find((c) => String(c._id) === String(goalId)) : null;

    const state = summarizeDomain(inDomain, domainStates);
    return {
      domain,
      ...state,
      summary: domainSummary(state),
      evidenceBySource: sourcesOf(domain),
      nextGoal: goal ? { id: goal._id, code: goal.code, name: goal.name } : null,
      competencies: inDomain.map((c) => {
        const state = stateById.get(String(c._id));
        return {
          id: c._id,
          code: c.code,
          name: c.name,
          status: state?.status ?? "not_assessed",
          level: state?.level ?? null,
          confidence: state?.confidence ?? null,
          evidenceCount: state?.evidenceCount ?? 0,
        };
      }),
    };
  });

  const [history, stories] = await Promise.all([
    getGrowthHistory(child, competencies, now, options),
    storyParticipation(child, now),
  ]);
  res.json({
    status: "success",
    childId: child._id,
    domains,
    period: options.period,
    from: history[0]?.from ?? null,
    to: history.at(-1)?.to ?? null,
    history,
    narrative: buildGrowthNarrative(history),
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
