// The XP a child earned on each planet in a week, for the dashboard's "Status at a glance". It comes
// from the rewards the child already has (features/progress/services/rewardRules.js), so the parent sees the same XP.
import Content from "../../content/models/Content.js";
import Progress from "../models/Progress.js";
import RewardEvent from "../models/RewardEvent.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { DOMAINS } from "../../../shared/constants.js";
import { addDays } from "../../../shared/days.js";

/** The XP on one planet in seven days that fills its bar. */
export const WEEKLY_PLANET_XP = 100;

// The rewards that are always of one planet. A placement test is not on a planet: it is left out.
const SOURCE_DOMAIN = {
  arabic_item: "arabic",
  quran_ayah: "quran",
  quran_session: "quran",
  faith_question: "faith",
  character_question: "character",
};

const idIn = (key) => key.slice(key.indexOf(":") + 1);

/** The rewards with XP from one day to another, as { domain, points, day }. */
async function planetRewards(child, from, to) {
  const rewards = await RewardEvent.find({
    childId: child._id,
    familyId: child.familyId,
    day: { $gte: from, $lte: to },
    points: { $gt: 0 },
  })
    .select("source key points day")
    .lean();

  // A finished lesson or story, and a mission done at home, are of their content's planet
  const idsOf = (source) => rewards.filter((r) => r.source === source).map((r) => idIn(r.key));
  const [lessons, missions] = await Promise.all([
    Progress.find({ childId: child._id, _id: { $in: idsOf("activity") } })
      .select("contentId")
      .lean(),
    TaskAssignment.find({ childId: child._id, _id: { $in: idsOf("family_task") } })
      .select("taskId")
      .lean(),
  ]);
  const contentOf = new Map([
    ...lessons.map((item) => [String(item._id), String(item.contentId)]),
    ...missions.map((item) => [String(item._id), String(item.taskId)]),
  ]);
  const contents = await Content.find({ _id: { $in: [...contentOf.values()] } })
    .select("domain type")
    .lean();
  const domainOf = new Map(
    // A story is played on the Story planet, whatever it teaches
    contents.map((item) => [
      String(item._id),
      item.type === "story" ? "future_skills" : item.domain,
    ]),
  );

  return rewards.flatMap(({ source, key, points, day }) => {
    const domain = SOURCE_DOMAIN[source] ?? domainOf.get(contentOf.get(idIn(key)));
    return domain ? [{ domain, points, day }] : [];
  });
}

/**
 * Each domain's XP in the seven days up to `today`, as a percentage of WEEKLY_PLANET_XP, and its
 * change from the seven days before. With fewer `days` (a week that is not over), the change is from
 * the same days of the week before, so Monday is not compared with a whole week. `sufficient`: the domains with at least three rewards on two
 * different days, which is enough to say how the child is doing.
 */
export async function weeklyPlanetXp(child, today, days = 7) {
  const from = addDays(today, 1 - days);
  const rewards = (await planetRewards(child, addDays(from, -7), today)).filter(
    ({ day }) => day >= from || day <= addDays(today, -7),
  );
  const percent = (xp) => Math.min(100, Math.round((xp / WEEKLY_PLANET_XP) * 100));

  const sufficient = [];
  const domains = DOMAINS.map((domain) => {
    const mine = rewards.filter((reward) => reward.domain === domain);
    const now = mine.filter((reward) => reward.day >= from);
    const sum = (list) => list.reduce((total, { points }) => total + points, 0);
    if (now.length >= 3 && new Set(now.map(({ day }) => day)).size >= 2) sufficient.push(domain);

    const xp = sum(now);
    const percentage = percent(xp);
    const previousPercentage = percent(sum(mine) - xp);
    const change = percentage - previousPercentage;
    // Nothing in both weeks is not "steady": there is nothing to compare
    const trend =
      mine.length === 0 ? null : change > 0 ? "improved" : change < 0 ? "declined" : "steady";
    return { domain, xp, percentage, previousPercentage, change: trend && change, trend };
  });
  return { domains, sufficient };
}
