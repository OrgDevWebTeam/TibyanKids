import { buildChildStatusSummary } from "../summaries/childStatusSummary.js";
import Competency from "../Models/Competency.js";
import EvidenceEvent from "../Models/EvidenceEvent.js";
import Progress from "../Models/Progress.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import { settings } from "../config/platformSettings.js";
import { DOMAINS } from "../constants/index.js";
import {
  deriveCompetencyState,
  summarizeDomain,
  calculateDomainPercentage,
} from "../growth/growthRules.js";
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { planetActivity } from "../summaries/planetActivity.js";
import AppError from "../utils/AppError.js";
import { findMyChild } from "../utils/findMyChild.js";

export async function getChildStatus(req, res) {
  const child = await findMyChild(req);

  if (!child || child.status !== "active") {
    throw new AppError(404, "Child not found");
  }

  const now = new Date();
  const timeZone = settings.timeZone;
  const to = dayOf(now, timeZone);
  const from = addDays(to, -6);
  const cutoff = startOfDay(from, timeZone);

  const scope = {
    childId: child._id,
    familyId: child.familyId,
  };

  const when = {
    $gte: cutoff,
    $lte: now,
  };

  const [competencies, events, activities, attempts, onPlanets] = await Promise.all([
    Competency.find({ active: true }).lean(),

    EvidenceEvent.find({
      ...scope,
      occurredAt: { $lte: now },
    })
      .sort({ occurredAt: 1, _id: 1 })
      .lean(),

    Progress.find({
      ...scope,
      status: "completed",
      completedAt: when,
    })
      .select("completedAt")
      .lean(),

    QuranAttempt.find({
      ...scope,
      createdAt: when,
      teacherDecision: { $ne: "poor_audio" },
    })
      .select("createdAt")
      .lean(),

    planetActivity(scope, when),
  ]);

  const recentEvents = events.filter((event) => event.occurredAt >= cutoff);

  const activeDays = new Set([
    ...recentEvents.map((event) => dayOf(event.occurredAt, timeZone)),
    ...activities.map((activity) => dayOf(activity.completedAt, timeZone)),
    ...attempts.map((attempt) => dayOf(attempt.createdAt, timeZone)),
    ...onPlanets.map((at) => dayOf(at, timeZone)),
  ]);

  const currentEvidence = new Map();
  const previousEvidence = new Map();

  for (const event of events) {
    const key = String(event.competencyId);

    if (!currentEvidence.has(key)) {
      currentEvidence.set(key, []);
    }

    currentEvidence.get(key).push(event);

    if (event.occurredAt < cutoff) {
      if (!previousEvidence.has(key)) {
        previousEvidence.set(key, []);
      }

      previousEvidence.get(key).push(event);
    }
  }

  const domains = DOMAINS.map((domain) => {
    const inDomain = competencies.filter((competency) => competency.domain === domain);

    const current = inDomain.map((competency) => currentEvidence.get(String(competency._id)) ?? []);

    const previous = inDomain.map(
      (competency) => previousEvidence.get(String(competency._id)) ?? [],
    );

    const states = current.map(deriveCompetencyState);

    const growth = summarizeDomain(inDomain, states);

    if (domain === "quran") {
      return { domain, ...growth };
    }

    const currentScore = calculateDomainPercentage(current);
    const previousScore = calculateDomainPercentage(previous);

    const percentage = currentScore === null ? null : Math.round(currentScore);

    const previousPercentage = previousScore === null ? null : Math.round(previousScore);

    const change =
      percentage === null || previousPercentage === null ? null : percentage - previousPercentage;

    const trend =
      change === null ? null : change > 0 ? "improved" : change < 0 ? "declined" : "steady";

    return {
      domain,
      ...growth,
      percentage,
      previousPercentage,
      change,
      trend,
    };
  });

  const sufficientDomains = DOMAINS.filter((domain) => {
    const activeIds = new Set(
      competencies
        .filter((competency) => competency.domain === domain)
        .map((competency) => String(competency._id)),
    );

    const items = recentEvents.filter(
      (event) =>
        event.domain === domain && event.weight > 0 && activeIds.has(String(event.competencyId)),
    );

    const sources = new Map();

    for (const item of items) {
      const key = item.sourceId ? `${item.sourceType}:${item.sourceId}` : String(item._id);

      if (!sources.has(key)) {
        sources.set(key, item);
      }
    }

    const distinctItems = [...sources.values()];

    const days = new Set(distinctItems.map((item) => dayOf(item.occurredAt, timeZone)));

    return distinctItems.length >= 3 && days.size >= 2;
  });

  res.status(200).json({
    status: "success",
    childId: child._id,
    from,
    to,
    activeDays: activeDays.size,
    totalDays: 7,
    evidenceStatus: sufficientDomains.length > 0 ? "sufficient" : "limited",
    summary: buildChildStatusSummary({
      domains,
      sufficientDomains,
      activeDays: activeDays.size,
    }),
    domains,
  });
}
