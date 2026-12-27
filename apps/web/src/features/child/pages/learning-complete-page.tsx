import { buttonClasses } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { Link, type LoaderFunctionArgs, redirect, useLoaderData } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { getChildDetails } from "@/shared/api/children-api";
import {
  COUNT_STEPS_MS,
  countAt,
  isLearningDone,
  keepLearningShown,
} from "@/features/child/utils/learning-day";
import { PET_SHIP_ART, type Pet, chosenPet } from "@/features/child/utils/pet-choice";
import { XpBolt } from "@/features/child/components/placement/level-reveal";
import { getRewards } from "@/shared/api/rewards-api";
import "@/shared/styles/child-world.css";
import { RotatePrompt } from "@/features/child/components/lesson/rotate-prompt";
import { SpaceBackground } from "@/shared/components/space-background";
import { planRows } from "@/features/child/utils/plan-rows";
import { getToday } from "@/features/child/api/today-api";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import "./learning-complete-page.css";

// FR-JRN-002, FR-GAM-001: the day's plan is finished (Figma "Child World · 6–8", section "15· Daily
// learning complete · celebration"). Once a day, when the child comes back to the Space home with
// every ayah and lesson of the plan done (today-page.tsx sends them here, after the streak's page
// when both are due): all the XP, counting up by today's. The button opens the Space home.

type LearningCompleteData = {
  childId: string;
  day: string;
  girl: boolean;
  pet: Pet;
  xp: number;
  xpToday: number;
};

export async function loader({
  params,
}: LoaderFunctionArgs): Promise<LearningCompleteData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  const [plan, rewards, details] = await Promise.all([
    getToday(session.token, child.id),
    getRewards(session.token, child.id),
    getChildDetails(session.token, child.id),
  ]);
  if (!plan.ok || !isLearningDone(planRows(plan.data, []))) {
    return redirect(`/${params.locale}/today`);
  }
  // Nothing to count: the day is kept as shown, so the home never sends back here.
  if (!rewards.ok) {
    keepLearningShown(child.id, plan.data.date);
    return redirect(`/${params.locale}/today`);
  }
  return {
    childId: child.id,
    day: plan.data.date,
    girl: details.ok && details.data.gender === "female",
    pet: chosenPet(child.id) ?? "cat",
    xp: rewards.data.xp,
    xpToday: rewards.data.xpToday,
  };
}

export function Component() {
  const { childId, day, girl, pet, xp, xpToday } = useLoaderData<LearningCompleteData>();
  const { dict, locale } = useI18n();
  const t = dict.learningComplete;
  const words = girl ? t.girl : t;

  useEffect(() => keepLearningShown(childId, day), [childId, day]);

  return (
    <div className="child-world" data-theme="dark">
      <PageTitle title={words.title} />
      <main className="cw-day">
        <SpaceBackground />
        <div className="cw-day-content">
          <h1 className="cw-day-title">{words.title}</h1>
          <XpCount xp={xp} today={xpToday} />
          <p className="cw-day-line">
            {xpToday > 0 ? plural(locale, xpToday, words.earned) : words.tomorrow}
          </p>
          <Link to={`/${locale}/today`} replace className={`${buttonClasses("fun")} cw-day-action`}>
            {t.back}
          </Link>
        </div>
        <div className="cw-day-pet">
          <img src={PET_SHIP_ART[pet].quiet} alt="" width={256} height={256} />
          <p className="cw-day-bubble">
            {t.cheer}
            <span aria-hidden="true" className="cw-day-bubble-tail" />
          </p>
        </div>
      </main>
      <RotatePrompt />
    </div>
  );
}

/**
 * "XP hero": the bolt, the number and "XP", left to right in both directions, as in the Arabic
 * frames. With reduced motion the total shows at once.
 */
function XpCount({ xp, today }: { xp: number; today: number }) {
  const { dict, locale } = useI18n();
  const [step, setStep] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? COUNT_STEPS_MS.length : 0,
  );

  useEffect(() => {
    const timers = COUNT_STEPS_MS.map((ms, index) =>
      window.setTimeout(() => setStep((now) => Math.max(now, index + 1)), ms),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return (
    <p dir="ltr" className="cw-day-xp">
      <span className="sr-only">{plural(locale, xp, dict.learningComplete.total)}</span>
      <XpBolt className="cw-day-bolt" />
      <span aria-hidden="true" className="cw-day-number">
        {/* The total holds the width, so nothing moves while the number counts. */}
        <span className="invisible">{formatNumber(locale, xp)}</span>
        <span>{formatNumber(locale, countAt(xp, today, step))}</span>
      </span>
      <span aria-hidden="true" className="cw-day-unit">
        {dict.learningComplete.unit}
      </span>
    </p>
  );
}
