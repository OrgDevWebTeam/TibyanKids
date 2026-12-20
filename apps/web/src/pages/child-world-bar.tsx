import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { LOCALES, LOCALE_NAMES } from "@/i18n/config";
import { formatNumber, formatTemplate } from "@/i18n/format";
import {
  type LevelName,
  type Rewards,
  levelOrder,
  levelShare,
} from "@/features/rewards/rewards-api";
import { useI18n } from "@/i18n/locale-data";
import { localizedPath } from "@/i18n/paths";
import { rememberLocale } from "@/i18n/preferred-locale";
import { getSession } from "@/lib/session/session-store";
import { ChildBell } from "./child-bell";
import { ChildMenu, FOCUS_RING, GLASS } from "./child-menu";
import { type ChildSummary } from "./child-summary";
import { type ChildLessonReminder } from "./use-child-lesson";
import "./child-world-bar.css";

/**
 * The top bar of the Child World screens (Figma "Child World · 6–8", Home nav bar and CW/Mobile
 * nav bar): the child's picture, name and level in a glass pill at the start, which opens the menu
 * with the way out; the level's XP bar in the middle; the bell and the language switch at the end. Controls are 40px (in 44px
 * tap targets) on a phone, 48 on a tablet and 56 on a desktop. The level and the XP show when the
 * API gave them.
 */
export function ChildWorldBar({
  reminder,
  summary = {},
}: {
  reminder?: ChildLessonReminder | undefined;
  summary?: ChildSummary;
}) {
  // The child the page opened with: logging out clears the session's child while the goodbye shows.
  const [child] = useState(() => {
    const session = getSession();
    return session.status === "signed-in" ? session.activeChild : undefined;
  });

  return (
    // Three columns of the same outer width, so the XP bar sits in the middle (Osama, 17/12)
    <header className="relative z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-12 pt-3 pb-4 tablet:px-10 tablet:pt-[26px] desktop:px-16 desktop:pt-8">
      {child && (
        <>
          <div className="min-w-0 justify-self-start">
            <ChildMenu child={child} summary={summary} />
          </div>
          <div className="justify-self-center">
            {summary.rewards && (
              <XpBar
                unassigned={summary.details?.level === null}
                rewards={summary.rewards}
                childId={child.id}
              />
            )}
          </div>
          <div className="flex items-center gap-1 justify-self-end tablet:gap-3">
            <ChildBell reminder={reminder} />
            <LanguageCircle />
          </div>
        </>
      )}
    </header>
  );
}

/**
 * Figma "Progress/XP bar" (Tibyan kids, COMPONENTS, 52:2219), in place of the XP pill (Osama, 17/12):
 * the level's badge (48px, color/action/primary) with its place (1 to 3), the zap chip and
 * "60 / 500 XP" on a header with the level's name at its end, and under it the track (12px, a 1px
 * border on color/reward/soft) filled in color/reward/default. The end is the XP of the level's
 * tasks, so the bar is full when they are done (docs/contracts/child-level.md). RTL mirrors it and
 * fills from the right. On a new level the badge pops (duration/500, easing/spring-pop); reduced
 * motion only fades. Not interactive. On the dark nav the words use the nav's light text.
 */
function XpBar({
  rewards,
  childId,
  unassigned,
}: {
  unassigned: boolean;
  rewards: Rewards;
  childId: string;
}) {
  const { dict, locale } = useI18n();
  const name = unassigned
    ? dict.teacher.students.unassigned
    : dict.spaceHome.levelNames[rewards.level];
  const numbers = { xp: rewards.levelXp, needed: rewards.levelXpNeeded };
  const label = formatTemplate(locale, dict.spaceHome.levelBar, numbers).replace("{level}", name);
  const levelUp = useLevelUp(childId, rewards.level);
  return (
    <div className="flex w-[clamp(9.5rem,34vw,22.5rem)] items-center gap-2 tablet:gap-3">
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-full bg-[#5b2eff] text-xl leading-7 font-bold text-white tablet:size-12 ${levelUp ? "cw-level-pop" : ""}`}
      >
        {unassigned ? "–" : formatNumber(locale, levelOrder(rewards.level))}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1">
            <span
              aria-hidden="true"
              className="grid size-5 shrink-0 place-items-center rounded-full bg-[#ffc53d] tablet:size-6"
            >
              <svg viewBox="0 0 24 24" fill="#1d1640" className="size-3 tablet:size-3.5">
                <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
              </svg>
            </span>
            <span className="truncate text-sm leading-5 font-bold text-[#f3f0ff] tablet:text-base tablet:leading-6">
              {formatTemplate(locale, dict.spaceHome.levelXp, numbers)}
            </span>
          </span>
          <span className="hidden shrink-0 text-sm leading-5 font-bold text-[#f3f0ff] tablet:inline tablet:text-base tablet:leading-6">
            {name}
          </span>
        </span>
        <span
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={rewards.levelXpNeeded}
          aria-valuenow={rewards.levelXp}
          title={label}
          className="block h-3 overflow-hidden rounded-full border border-[#d9d5ea] bg-[#fff4de]"
        >
          <span
            className="block h-full rounded-full bg-[#e5a300] transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${levelShare(rewards) * 100}%` }}
          />
        </span>
      </span>
    </div>
  );
}

/** Whether the child reached this level since the bar last showed in this tab. */
function useLevelUp(childId: string, level: LevelName): boolean {
  const key = `tibyan:child-level:${childId}`;
  const [up] = useState(() => {
    const seen = sessionStorage.getItem(key);
    return seen !== null && seen !== level;
  });
  useEffect(() => {
    sessionStorage.setItem(key, level);
  }, [key, level]);
  return up;
}

/** What the language switch shows: the other language in short, as the frames write it. */
const SHORT_NAMES = { ar: "ع", en: "En" } as const;

/** "Language switch": a glass circle that opens the same page in the other language. */
function LanguageCircle() {
  const { dict, locale } = useI18n();
  const { pathname, search, state } = useLocation();
  const other = LOCALES.find((item) => item !== locale) ?? locale;
  return (
    <nav aria-label={dict.languageSwitcher.label}>
      <Link
        to={localizedPath(pathname, other) + search}
        state={state}
        hrefLang={other}
        lang={other}
        aria-label={LOCALE_NAMES[other]}
        onClick={() => rememberLocale(other)}
        className={`grid size-11 place-items-center rounded-full tablet:size-12 desktop:size-14 ${FOCUS_RING}`}
      >
        <span
          className={`grid size-10 place-items-center rounded-full text-lg leading-6 font-bold backdrop-blur-[17.5px] hover:bg-[rgb(255_255_255/0.1)] tablet:size-12 desktop:size-14 ${GLASS}`}
        >
          {SHORT_NAMES[other]}
        </span>
      </Link>
    </nav>
  );
}
