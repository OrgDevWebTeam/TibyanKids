import Competency from "../Models/Competency.js";
import GrowthState from "../Models/GrowthState.js";
import config from "../config/env.js";
import { DOMAINS } from "../constants/index.js";
import { summarizeDomain } from "../growth/growthRules.js";
import { collectWeeklyEvidence } from "../summaries/weeklyInsights.js";
import { dayOf } from "../summaries/days.js";
import { weekOf } from "../summaries/weeks.js";
import AppError from "../utils/AppError.js";
import { findMyChild } from "../utils/findMyChild.js";

export async function getChildStatus(req, res) {
  const child = await findMyChild(req);

  if (!child || child.status !== "active") {
    throw new AppError(404, "Child not found");
  }

  const timeZone = config.familyTimeZone;
  const period = weekOf(dayOf(new Date(), timeZone));

  const [evidence, competencies, states] = await Promise.all([
    collectWeeklyEvidence(child, period.from, timeZone),
    Competency.find({ active: true }).lean(),
    GrowthState.find({ childId: child._id }).lean(),
  ]);

  const stateById = new Map(states.map((state) => [String(state.competencyId), state]));

  const domains = DOMAINS.map((domain) => {
    const inDomain = competencies.filter((competency) => competency.domain === domain);

    const domainStates = inDomain
      .map((competency) => stateById.get(String(competency._id)))
      .filter(Boolean);

    return {
      domain,
      ...summarizeDomain(inDomain, domainStates),
    };
  });

  res.status(200).json({
    status: "success",
    childId: child._id,
    from: period.from,
    to: period.to,
    activeDays: evidence.activeDays,
    totalDays: 7,
    evidenceStatus: Object.values(evidence.evidenceByDomain).some((domain) => domain.sufficient)
      ? "sufficient"
      : "limited",
    domains,
  });
}
