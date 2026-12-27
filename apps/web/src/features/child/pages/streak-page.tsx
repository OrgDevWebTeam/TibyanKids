import { buttonClasses } from "@tibyan/ui";
import { useEffect } from "react";
import { Link, type LoaderFunctionArgs, redirect, useLoaderData } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { getChildDetails } from "@/shared/api/children-api";
import { PET_SHIP_ART, type Pet, chosenPet } from "@/features/child/utils/pet-choice";
import { XpBadge } from "@/features/child/components/placement/level-reveal";
import { type Rewards, getRewards } from "@/shared/api/rewards-api";
import "@/shared/styles/child-world.css";
import { RotatePrompt } from "@/features/child/components/lesson/rotate-prompt";
import { SpaceBackground } from "@/shared/components/space-background";
import { FlameGlyph } from "@/features/child/components/home/flame-glyph";
import { dayDate, isMilestone, keepCelebrated, weekOf } from "@/features/child/utils/streak-day";
import { formatDate, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
// The pet's and its bubble's styles (mp-*) come with the Manners planet's celebration.
import "@/features/child/styles/manners-planet.css";
import "./streak-page.css";

// SCR-C06, FR-GAM-001: the streak celebration (Figma "Child World · 6–8", section "10· Streak
// celebration"). Once a day, when the child comes back to the Space home with all of the
// day's tasks done (today-page.tsx sends them here): the days in a row over the week's card, or the gold
// flame every seventh day. "Continue" opens the Space home. Everything shown is the API's.

type StreakData = {
  childId: string;
  girl: boolean;
  pet: Pet;
  rewards: Rewards;
};

/** Reads the child's days in a row. */
export async function loader({ params }: LoaderFunctionArgs): Promise<StreakData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  const [rewards, details] = await Promise.all([
    getRewards(session.token, child.id),
    getChildDetails(session.token, child.id),
  ]);
  // Nothing to celebrate, or the API did not say: the home opens, and never sends back here.
  if (!rewards.ok || !rewards.data.activeToday || rewards.data.streak < 1) {
    return redirect(`/${params.locale}/today`);
  }
  return {
    childId: child.id,
    girl: details.ok && details.data.gender === "female",
    pet: chosenPet(child.id) ?? "cat",
    rewards: rewards.data,
  };
}

/** "XP count (count-up · HOLD steps)", in the card and above the gold flame. */
const CARD_STEPS_MS = [2400, 2500, 2600, 2700, 2800] as const;
const MILESTONE_STEPS_MS = [3000, 3100, 3200, 3350, 3500] as const;

/** Celebrates the days in a row. */
export function Component() {
  const { childId, girl, pet, rewards } = useLoaderData<StreakData>();
  const { dict, locale } = useI18n();
  const t = dict.streak;
  const milestone = isMilestone(rewards.streak);
  const words = girl ? t.girl : t;
  const today = rewards.week.at(-1)?.date;

  useEffect(() => {
    if (today) keepCelebrated(childId, today);
  }, [childId, today]);

  return (
    <div className="child-world" data-theme="dark">
      <PageTitle title={t.title} />
      <main className={`cw-streak ${milestone ? "is-milestone" : "is-daily"}`}>
        <SpaceBackground />
        <div className="cw-streak-content">
          {milestone && rewards.xpToday > 0 && (
            <XpBadge xp={rewards.xpToday} steps={MILESTONE_STEPS_MS} />
          )}
          <div aria-hidden="true" className="cw-streak-stage">
            <span className="cw-streak-glow is-outer" />
            <span className="cw-streak-glow is-middle" />
            {milestone && <span className="cw-streak-glow is-inner" />}
            <FlameGlyph className="cw-streak-flame" color={milestone ? "gold" : "streak"} />
            <span className="cw-streak-spark" />
          </div>
          {milestone ? (
            <div className="cw-streak-copy">
              <p className="cw-streak-kicker">{t.growing}</p>
              <h1 className="cw-streak-title">{plural(locale, rewards.streak, t.milestone)}</h1>
            </div>
          ) : (
            <>
              <div className="cw-streak-copy">
                <h1 className="cw-streak-title">{plural(locale, rewards.streak, t.days)}</h1>
                <p className="cw-streak-subtitle">{t.keepBurning}</p>
              </div>
              <WeekCard rewards={rewards} />
            </>
          )}
          <Link
            to={`/${locale}/today`}
            replace
            className={`${buttonClasses("fun")} cw-streak-action`}
          >
            {t.continue}
          </Link>
        </div>
        <div className="mp-cel-pet">
          <img src={PET_SHIP_ART[pet].quiet} alt="" width={256} height={256} />
          <p className="mp-bubble mp-cel-bubble">
            {milestone ? words.amazing : words.cheer}
            <span aria-hidden="true" className="mp-bubble-tail" />
          </p>
        </div>
      </main>
      <RotatePrompt />
    </div>
  );
}

/** CW/This week: today's XP, Monday to Sunday, and the best streak. */
function WeekCard({ rewards }: { rewards: Rewards }) {
  const { dict, locale } = useI18n();
  const t = dict.streak;
  const today = rewards.week.at(-1)?.date;
  const name = (date: string, weekday: "long" | "short" | "narrow") =>
    formatDate(locale, dayDate(date), { weekday, timeZone: "UTC" });

  return (
    <section className="cw-streak-week" aria-labelledby="streak-week">
      <div className="cw-streak-week-head">
        <h2 id="streak-week">{t.thisWeek}</h2>
        {rewards.xpToday > 0 && <XpBadge xp={rewards.xpToday} steps={CARD_STEPS_MS} />}
      </div>
      <ol className="cw-streak-days">
        {weekOf(rewards.week).map(({ date, state }) => (
          <li key={date}>
            <span className="sr-only">
              {state === "done"
                ? t.dayDone.replace("{day}", name(date, "long"))
                : name(date, "long")}
            </span>
            <span
              aria-hidden="true"
              className={`cw-streak-dot is-${state} ${date === today ? "is-today" : ""}`}
            >
              {state === "done" && <FlameGlyph className="cw-streak-dot-flame" />}
              {state === "next" && (
                <svg viewBox="0 0 44 44" className="cw-streak-ring">
                  <circle cx="22" cy="22" r="20.5" />
                </svg>
              )}
            </span>
            {/* One letter on phones and in Arabic, as in the design. */}
            <span aria-hidden="true" className="cw-streak-day is-wide">
              {name(date, locale === "ar" ? "narrow" : "short")}
            </span>
            <span aria-hidden="true" className="cw-streak-day is-compact">
              {name(date, "narrow")}
            </span>
          </li>
        ))}
      </ol>
      <p className="cw-streak-best">
        <FlameGlyph className="cw-streak-best-flame" />
        {plural(locale, rewards.best, t.best)}
      </p>
    </section>
  );
}
