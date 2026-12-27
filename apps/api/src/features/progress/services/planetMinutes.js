// How long a child was on each planet, a day at a time, for the "Growth history" chart and the bars
// of Child growth. The app counts it while a planet is open (PlanetTime). A day from before it was
// counted for every family has no such record: its time is worked out from what the child did, as in
// the weekly report (features/progress/services/learningTimeRules.js), so it is an estimate.
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import Content from "../../content/models/Content.js";
import FaithAttempt from "../../content/models/FaithAttempt.js";
import PlanetTime from "../models/PlanetTime.js";
import Progress from "../models/Progress.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { sittingMinutes } from "./learningTimeRules.js";

/** The planet of each growth domain on the page. Quran has its own page. */
export const DOMAIN_PLANET = Object.freeze({
  character: "character",
  arabic: "arabic",
  future_skills: "story",
  faith: "faith",
});
const PLANET_DOMAIN = Object.fromEntries(
  Object.entries(DOMAIN_PLANET).map(([domain, planet]) => [planet, domain]),
);

/** The child's minutes, as a Map from "<domain> <day>". Days without any are not in it. */
export async function planetMinutes(child, timeZone = settings.timeZone) {
  const scope = { childId: child._id, familyId: child.familyId };
  const [counted, arabic, answers, lessons] = await Promise.all([
    PlanetTime.find(scope).select("planet day seconds").lean(),
    ArabicAttempt.find(scope).select("createdAt").lean(),
    FaithAttempt.find(scope).select("planet createdAt").lean(),
    Progress.find({ ...scope, startedAt: { $ne: null } })
      .select("contentId startedAt completedAt")
      .lean(),
  ]);
  const contents = await Content.find({
    _id: { $in: lessons.map((item) => item.contentId) },
    type: { $in: ["lesson", "story"] },
  })
    .select("domain type")
    .lean();
  const domainOf = new Map(
    // A story is played on the Story planet, whatever it teaches
    contents.map((item) => [
      String(item._id),
      item.type === "story" ? "future_skills" : item.domain,
    ]),
  );

  const steps = new Map();
  const step = (domain, at) => {
    if (!at || !Object.hasOwn(DOMAIN_PLANET, domain)) return;
    const key = `${domain} ${dayOf(at, timeZone)}`;
    if (!steps.has(key)) steps.set(key, []);
    steps.get(key).push(at);
  };
  for (const item of arabic) step("arabic", item.createdAt);
  for (const item of answers) step(item.planet ?? "faith", item.createdAt);
  for (const item of lessons) {
    const domain = domainOf.get(String(item.contentId));
    step(domain, item.startedAt);
    step(domain, item.completedAt);
  }

  const minutes = new Map([...steps].map(([key, times]) => [key, sittingMinutes(times)]));
  // What was counted wins over the estimate
  for (const { planet, day, seconds } of counted) {
    const domain = PLANET_DOMAIN[planet];
    if (domain && seconds > 0) minutes.set(`${domain} ${day}`, seconds / 60);
  }
  return minutes;
}

/** The minutes a day on a domain's planet from one day to another, to one decimal. */
export function averageMinutes(minutes, domain, from, to) {
  let total = 0;
  let days = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    total += minutes.get(`${domain} ${day}`) ?? 0;
    days += 1;
  }
  return days > 0 ? Math.round((total / days) * 10) / 10 : 0;
}

const NAMES = {
  character: { en: "Manners", ar: "الأخلاق" },
  arabic: { en: "Arabic", ar: "العربية" },
  future_skills: { en: "Stories", ar: "القصص" },
  faith: { en: "Faith", ar: "الإيمان" },
};

/** The week's number in the year, of its middle day, as the chart names it ("W44"). */
function weekNumber(from) {
  const thursday = new Date(`${addDays(from, 3)}T00:00:00Z`);
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  return Math.floor((thursday - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86_400_000 / 7) + 1;
}

/** A point's name under the chart, in both languages. */
function pointName(from, step) {
  if (step === "week") {
    const week = weekNumber(from);
    return { en: `Week ${week}`, ar: `الأسبوع ${week}` };
  }
  const options =
    step === "day"
      ? { day: "numeric", month: "long", timeZone: "UTC" }
      : { month: "long", timeZone: "UTC" };
  const date = new Date(`${from}T00:00:00Z`);
  return {
    en: new Intl.DateTimeFormat("en-GB", options).format(date),
    ar: new Intl.DateTimeFormat("ar-u-nu-latn", options).format(date),
  };
}

/** The line under the chart: where the time on the planets is heading, and which has the most. */
export function timeNarrative(history, step, today) {
  const domains = Object.keys(DOMAIN_PLANET);
  const at = (point, domain) => point.domains.find((d) => d.domain === domain)?.minutes ?? 0;
  const totals = history.map((point) => domains.reduce((sum, d) => sum + at(point, d), 0));
  if (!totals.some((total) => total > 0)) {
    return {
      en: "No time on the planets in this period yet.",
      ar: "لا وقت على الكواكب في هذه الفترة بعد.",
    };
  }

  const spent = (domain) => history.reduce((sum, point) => sum + at(point, domain), 0);
  const most = NAMES[domains.reduce((best, d) => (spent(d) > spent(best) ? d : best))];
  const tail = { en: `${most.en} gets the most time.`, ar: `الوقت الأكبر لكوكب ${most.ar}.` };

  // Today, or the week or month still running, is not less time yet: it is not over
  let last = totals.length - 1;
  if (last > 0 && history[last].to === today && totals[last] < totals[last - 1]) last -= 1;

  let start = last;
  let rises = 0;
  for (let index = last; index > 0 && totals[index - 1] <= totals[index]; index -= 1) {
    if (totals[index - 1] < totals[index]) {
      rises += 1;
      start = index;
    }
  }
  if (rises > 0) {
    const since = pointName(history[start].from, step);
    return rises > 1
      ? {
          en: `Steady climb since ${since.en} — ${tail.en}`,
          ar: `صعود ثابت منذ ${since.ar} — ${tail.ar}`,
        }
      : {
          en: `More time on the planets since ${since.en} — ${tail.en}`,
          ar: `وقت أطول على الكواكب منذ ${since.ar} — ${tail.ar}`,
        };
  }
  // The last time it was different: with days off since, that was before them
  const before = totals.slice(0, last).findLast((total) => total !== totals[last]);
  return before > totals[last]
    ? {
        en: `Less time on the planets lately — ${tail.en}`,
        ar: `وقت أقل على الكواكب مؤخرًا — ${tail.ar}`,
      }
    : {
        en: `Time on the planets is steady — ${tail.en}`,
        ar: `الوقت على الكواكب ثابت — ${tail.ar}`,
      };
}
