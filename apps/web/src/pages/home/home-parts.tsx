import { type ReactNode, useId, useState } from "react";
import satelliteUrl from "@/assets/home/satellite.webp";
import { CloseIcon, ListChecksIcon } from "@/features/dashboard/dashboard-icons";
import { PET_SHIP_ART, type Pet } from "@/features/pet/pet-choice";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { takeFirstVisit } from "./home-world";
import "./home-parts.css";

// What both Space homes share (Figma "Child World · 6–8", sections 5 and 9): the sky's glow and
// satellite, the bottom bar (the pet in its ship, the streak and the missions button) and the
// missions pop-up.

/** The violet glow and the satellite behind the planets; its loop is 82s, or 72s in section 5. */
export function HomeSky({ orbit = false }: { orbit?: boolean }) {
  return (
    <>
      <div aria-hidden="true" className="cw-home-glow" />
      <img
        src={satelliteUrl}
        alt=""
        className="cw-home-satellite"
        data-orbit={orbit || undefined}
      />
    </>
  );
}

type HomeBottomProps = {
  childId: string;
  childName: string;
  pet?: Pet;
  /** Days in a row; missing when the API did not say. */
  streak?: number;
  /** How many missions today has (the missions button's count). */
  count: number;
  /** What the pet says in place of its greeting: the lesson about to start. */
  reminder?: ReactNode;
  onMissions: () => void;
};

/**
 * "Bottom bar · pet dock + streak + missions". The pet greets the child on the first visit only.
 * The pet's meals come with the API's done missions.
 */
export function HomeBottom({
  childId,
  childName,
  pet,
  streak,
  count,
  reminder,
  onMissions,
}: HomeBottomProps) {
  const { dict } = useI18n();
  const [firstVisit] = useState(() => takeFirstVisit(childId));
  return (
    <div className="cw-home-bottom">
      {pet ? (
        <div className="cw-home-pet">
          <img
            src={firstVisit || reminder ? PET_SHIP_ART[pet].waving : PET_SHIP_ART[pet].quiet}
            alt=""
            width={256}
            height={256}
          />
          {reminder}
          {firstVisit && !reminder && (
            <p className="cw-home-bubble">
              <bdi className="cw-home-bubble-body">
                {dict.spaceHome.greeting.replace("{name}", childName)}
              </bdi>
              <span aria-hidden="true" className="cw-home-bubble-tail" />
            </p>
          )}
        </div>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-2 tablet:gap-3">
        {streak !== undefined && <Streak days={streak} />}
        <MissionsButton count={count} onOpen={onMissions} />
      </div>
    </div>
  );
}

/**
 * "My streak (purple)": 40 / 52 / 56px high in world/streak/fill, the gold flame (flickering in
 * 0.9s, still with reduced motion), the days in a row and the words under them.
 */
function Streak({ days }: { days: number }) {
  const { dict, locale } = useI18n();
  const t = dict.spaceHome;
  const gradient = useId();
  return (
    <p className="flex h-10 items-center gap-1.5 rounded-full border border-[rgb(255_255_255/0.16)] bg-[#7c5cff] ps-2 pe-3.5 text-[#f3f0ff] tablet:h-[52px] tablet:gap-2.5 tablet:ps-3 tablet:pe-[18px] desktop:h-14">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="cw-home-flame size-6 shrink-0 tablet:size-8"
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffe08a" />
            <stop offset="0.5" stopColor="#ffc53d" />
            <stop offset="1" stopColor="#ff9f1c" />
          </linearGradient>
        </defs>
        <path
          fill={`url(#${gradient})`}
          d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
        />
        <path
          fill="#fff4cc"
          d="M12.1 13.8c1.5 1.2 3.1 2.4 3.1 4.2a3.2 3.03 0 0 1-6.4 0c0-.7.2-1.3.6-1.8.3.4.8.6 1.3.5.9-.2 1.3-1.4 1.4-2.9z"
        />
      </svg>
      <span className="flex flex-col">
        <span className="text-[15px] leading-5 font-bold tablet:text-base tablet:leading-6">
          {plural(locale, days, t.streakDays)}
        </span>
        <span className="text-[13px] leading-[18px] font-medium opacity-85 tablet:text-sm tablet:leading-5">
          {t.streak}
        </span>
      </span>
    </p>
  );
}

const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] backdrop-blur-md text-[#f3f0ff]";
const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * "Missions": a glass pill (56 / 52 / 40px, in a 44px tap target on phones) with list-checks,
 * the word and the count on coral.
 */
function MissionsButton({ count, onOpen }: { count: number; onOpen: () => void }) {
  const { dict } = useI18n();
  const t = dict.spaceHome;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`grid h-11 place-items-center rounded-full tablet:h-[52px] desktop:h-14 ${FOCUS_RING}`}
    >
      <span
        className={`flex h-10 items-center gap-1.5 rounded-full ps-2.5 pe-3.5 text-[15px] leading-[22px] font-bold tablet:h-[52px] tablet:gap-2.5 tablet:ps-3.5 tablet:pe-[18px] tablet:text-base desktop:h-14 ${GLASS}`}
      >
        <ListChecksIcon className="size-5 shrink-0 rtl:-scale-x-100 tablet:size-6" />
        {t.missions}
        <span className="rounded-full bg-[#ff7a59] px-2 text-[13px] leading-[18px] text-[#1a0d05] tablet:px-2.5 tablet:py-0.5 tablet:text-sm tablet:leading-5">
          {count}
        </span>
      </span>
    </button>
  );
}

type MissionsPopupProps = {
  ref: React.Ref<HTMLDialogElement>;
  count: number;
  children: ReactNode;
};

/**
 * "Today's missions" (Figma section "6 · Mission flow", step 1, "Mission pop-up · centred
 * modal"), opened from the missions button: Glass/Child · Surface in the middle of the screen over
 * the scrim (#08051A at 60%), 404 / 420 / 480px wide, fading and scaling in (0.96 → 1, 240ms). The
 * title, how many missions there are, ✕, and the day's missions. Closed by ✕, Escape or a tap on
 * the scrim.
 */
export function MissionsPopup({ ref, count, children }: MissionsPopupProps) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const titleId = useId();
  return (
    // A tap on the scrim lands on the dialog itself, outside its content.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="cw-home-popup m-auto max-h-[calc(100dvh-16px)] w-[min(404px,calc(100%-32px))] flex-col gap-3 overflow-y-auto rounded-[32px] border border-[rgb(255_255_255/0.16)] bg-[rgb(30_22_69/0.96)] p-5 text-[#f3f0ff] backdrop-blur-xl backdrop:bg-[rgb(8_5_26/0.6)] open:flex tablet:w-[420px] tablet:gap-4 tablet:rounded-[36px] tablet:p-7 desktop:w-[480px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2
            id={titleId}
            className={`text-lg font-bold tablet:text-[32px] ${
              locale === "ar" ? "leading-7 tablet:leading-12" : "leading-6 tablet:leading-10"
            }`}
          >
            {t.missionsTitle}
          </h2>
          <p
            className={`text-[13px] font-medium text-[#a99bdb] tablet:text-base ${
              locale === "ar" ? "leading-5 tablet:leading-7" : "leading-[18px] tablet:leading-6"
            }`}
          >
            {count === 0 ? t.emptyTitle : plural(locale, count, t.missionCount)}
          </p>
        </div>
        <button
          type="button"
          aria-label={dict.childMode.close}
          onClick={(event) => event.currentTarget.closest("dialog")?.close()}
          className={`grid size-11 shrink-0 place-items-center rounded-full tablet:size-[52px] ${GLASS} ${FOCUS_RING}`}
        >
          <CloseIcon className="size-[22px] tablet:size-6" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
