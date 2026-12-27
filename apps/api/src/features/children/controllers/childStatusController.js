import { buildChildStatusSummary } from "../../progress/services/childStatusSummary.js";
import Competency from "../../progress/models/Competency.js";
import EvidenceEvent from "../../progress/models/EvidenceEvent.js";
import Progress from "../../progress/models/Progress.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { deriveCompetencyState, summarizeDomain } from "../../progress/services/growthRules.js";
import { addDays, dayOf, startOfDay } from "../../../shared/days.js";
import { weeklyPlanetXp } from "../../progress/services/planetXp.js";
import { planetActivity } from "../../progress/services/planetActivity.js";
import AppError from "../../../shared/AppError.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";

/** The child's last seven days, for the parent's dashboard. */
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

  const evidence = new Map();
  for (const event of events) {
    const key = String(event.competencyId);
    if (!evidence.has(key)) evidence.set(key, []);
    evidence.get(key).push(event);
  }

  // The bars, "On track" and the sentence are about the XP earned on each planet
  const { domains: xp, sufficient } = await weeklyPlanetXp(child, to);
  const domains = xp.map((item) => {
    const inDomain = competencies.filter((competency) => competency.domain === item.domain);
    const states = inDomain.map((competency) =>
      deriveCompetencyState(evidence.get(String(competency._id)) ?? []),
    );
    return { ...summarizeDomain(inDomain, states), ...item };
  });
  const onTrack = sufficient.length > 0;

  res.status(200).json({
    status: "success",
    childId: child._id,
    from,
    to,
    activeDays: activeDays.size,
    totalDays: 7,
    evidenceStatus: onTrack ? "sufficient" : "limited",
    summary: buildChildStatusSummary({
      name: child.name,
      domains,
      onTrack,
      activeDays: activeDays.size,
    }),
    domains,
  });
}
