import Competency from "../models/Competency.js";
import EvidenceEvent from "../models/EvidenceEvent.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { calculateDomainPercentage } from "./growthRules.js";
import { weekRange } from "../../../shared/weeks.js";

const REPORT_DOMAINS = ["character", "arabic", "future_skills", "faith"];

/** Each subject's percentage this week, and the change from last week. */
export async function getWeeklyPercentages(child, from, timeZone = settings.timeZone) {
  const range = weekRange(from, timeZone);

  const competencies = await Competency.find({
    active: true,
    domain: { $in: REPORT_DOMAINS },
  })
    .select("_id domain")
    .lean();

  const events = await EvidenceEvent.find({
    childId: child._id,
    familyId: child.familyId,
    competencyId: {
      $in: competencies.map((c) => c._id),
    },
    occurredAt: {
      $lt: range.to,
    },
  })
    .sort({ occurredAt: 1, _id: 1 })
    .select("competencyId weight result occurredAt")
    .lean();

  const currentEvidence = new Map();
  const previousEvidence = new Map();

  for (const event of events) {
    const key = String(event.competencyId);

    if (!currentEvidence.has(key)) {
      currentEvidence.set(key, []);
    }

    currentEvidence.get(key).push(event);

    if (event.occurredAt < range.from) {
      if (!previousEvidence.has(key)) {
        previousEvidence.set(key, []);
      }

      previousEvidence.get(key).push(event);
    }
  }

  return REPORT_DOMAINS.map((domain) => {
    const inDomain = competencies.filter((competency) => competency.domain === domain);

    const current = calculateDomainPercentage(
      inDomain.map((c) => currentEvidence.get(String(c._id)) ?? []),
    );

    const previous = calculateDomainPercentage(
      inDomain.map((c) => previousEvidence.get(String(c._id)) ?? []),
    );

    const percentage = current === null ? null : Math.round(current);

    const previousPercentage = previous === null ? null : Math.round(previous);

    const change =
      percentage === null || previousPercentage === null ? null : percentage - previousPercentage;

    const trend =
      change === null ? null : change > 0 ? "improved" : change < 0 ? "declined" : "steady";

    return {
      domain,
      percentage,
      previousPercentage,
      change,
      trend,
    };
  });
}
