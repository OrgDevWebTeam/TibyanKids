import { useState } from "react";
import { Link, useLocation } from "react-router";
import { LOCALES, LOCALE_NAMES } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import { getSession } from "@/shared/session/session-store";
import { ChildBell } from "./child-bell";
import { ChildMenu, FOCUS_RING, GLASS } from "./child-menu";
import { type ChildSummary } from "@/features/child/utils/child-summary";
import { type ChildLessonReminder } from "@/features/child/hooks/use-child-lesson";

/**
 * The top bar of the Child World screens (Figma "Child World · 6–8", Home nav bar and CW/Mobile
 * nav bar): the child's picture, name and level in a glass pill at the start, which opens the menu
 * with the way out; the XP, the bell and the language switch at the end. Controls are 40px (in 44px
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
    <header className="relative z-10 flex items-center justify-between gap-4 px-12 pt-3 pb-4 tablet:px-10 tablet:pt-[26px] desktop:px-16 desktop:pt-8">
      {child && <ChildMenu child={child} summary={summary} />}
      {child && (
        <div className="flex items-center gap-1 tablet:gap-3">
          <div className="flex items-center gap-1">
            {summary.rewards && <Xp total={summary.rewards.xp} />}
            <ChildBell reminder={reminder} />
          </div>
          <LanguageCircle />
        </div>
      )}
    </header>
  );
}

/** "XP (glass · reward yellow)": the zap and the total, "1,240 XP" in both languages. */
function Xp({ total }: { total: number }) {
  const { dict, locale } = useI18n();
  return (
    <p
      className={`flex h-10 items-center gap-1.5 rounded-full ps-2.5 pe-3.5 backdrop-blur-[17.5px] tablet:h-12 tablet:ps-4 tablet:pe-5 desktop:h-14 ${GLASS}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="#ffc53d"
        className="size-5 shrink-0 tablet:size-6"
      >
        <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
      </svg>
      <span
        dir="ltr"
        className="text-[15px] leading-[22px] font-bold whitespace-nowrap text-[#ffc53d] tablet:text-base tablet:leading-6"
      >
        {dict.spaceHome.xp.replace("{n}", formatNumber(locale, total))}
      </span>
    </p>
  );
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
