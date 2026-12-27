// The minutes a day a plan gives on each planet. The open planet says every few seconds that the
// child is there; the time between two of those is added up. When it is used up, the child finishes
// the step they are on (the app does that) and the planet does not open again until tomorrow.
import PlanetTime from "../models/PlanetTime.js";
import { limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { dayOf } from "../../../shared/days.js";

// The app speaks up every 20 seconds. A longer silence was not on the planet: closed, or asleep
export const LONGEST_GAP_MS = 45 * 1000;

const keyOf = (child, planet, now) => ({
  childId: child._id,
  planet,
  day: dayOf(now, settings.timeZone),
});

const view = (limitMinutes, seconds = 0) => ({
  limitMinutes,
  usedSeconds: Math.round(seconds),
  over: limitMinutes !== null && seconds >= limitMinutes * 60,
});

/** The minutes a day on a planet. null: no limit. 0: a custom plan without this planet. */
async function minutesOn(planet, child, now) {
  const { minutes } = await limitsOfFamily(child.familyId, now);
  return minutes[planet];
}

/** The child's time on a planet today, for the plan's limit. */
export async function planetTime(child, planet, now = new Date()) {
  const minutes = await minutesOn(planet, child, now);
  if (!minutes) return view(minutes);
  const today = await PlanetTime.findOne(keyOf(child, planet, now)).lean();
  return view(minutes, today?.seconds);
}

/**
 * The child is on the planet now: adds the time since it last said so, unless they `arrived` just now
 * (the clock stood still while they were away). Also without a limit, because
 * Child growth shows it. A planet that is not in the plan is not open, so it has no time.
 */
export async function onPlanet(child, planet, { arrived = false, now = new Date() } = {}) {
  const minutes = await minutesOn(planet, child, now);
  if (minutes === 0) return view(minutes);
  // Worked out in the database, so two open tabs never count the same seconds twice
  const gap = arrived ? 0 : { $subtract: [now, { $ifNull: ["$seenAt", now] }] };
  const today = await PlanetTime.findOneAndUpdate(
    keyOf(child, planet, now),
    [
      {
        $set: {
          familyId: child.familyId,
          seconds: {
            $add: [
              { $ifNull: ["$seconds", 0] },
              {
                $cond: [
                  { $and: [{ $gt: [gap, 0] }, { $lte: [gap, LONGEST_GAP_MS] }] },
                  { $divide: [gap, 1000] },
                  0,
                ],
              },
            ],
          },
          seenAt: { $max: [{ $ifNull: ["$seenAt", now] }, now] },
        },
      },
    ],
    { upsert: true, returnDocument: "after", updatePipeline: true },
  ).lean();
  return view(minutes, today.seconds);
}

/** Before a planet opens a lesson. */
export async function assertPlanetOpen(child, planet) {
  const { over, limitMinutes } = await planetTime(child, planet);
  if (over)
    throw overLimit(
      limitMinutes === 0
        ? "This planet is not in the plan"
        : "The time on this planet is over for today",
    );
}
