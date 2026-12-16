import { type ReactNode, type RefObject, useEffect, useId, useState } from "react";
import satelliteUrl from "@/assets/home/satellite.webp";
import { CloseIcon, ListChecksIcon } from "@/features/dashboard/dashboard-icons";
import { type MissionFlow } from "@/features/missions/mission-flow";
import { type Meals } from "@/features/missions/missions-api";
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

/** Today's missions as the bar and the pop-up count them, and the steps after a Done. */
export type TodaysCount = {
  /** How many missions today has. */
  count: number;
  /** How many are done; missing while the API cannot say it for all of them. */
  done?: number;
  flow: Pick<MissionFlow, "cheer" | "ate" | "meals">;
};

type HomeBottomProps = TodaysCount & {
  childId: string;
  childName: string;
  pet?: Pet;
  /** Days in a row; missing when the API did not say. */
  streak?: number;
  /** What the pet says in place of its greeting: the lesson about to start. */
  reminder?: ReactNode;
  onMissions: () => void;
};

/**
 * "Bottom bar · pet dock + streak + missions". The pet greets the child on the first visit only,
 * and cheers after a mission ("Great job!", then "Yum! +1 meal"). Its meals show once the API has
 * them.
 */
export function HomeBottom({
  childId,
  childName,
  pet,
  streak,
  count,
  done,
  flow,
  reminder,
  onMissions,
}: HomeBottomProps) {
  const { dict } = useI18n();
  const t = dict.spaceHome;
  const [firstVisit] = useState(() => takeFirstVisit(childId));
  const cheer =
    flow.cheer === "great" ? t.greatJob : flow.cheer === "meal" && flow.ate ? t.oneMeal : undefined;
  // One bubble at a time: the cheer, else the lesson about to start, else the greeting.
  const greets = firstVisit && !reminder && !cheer;
  return (
    <div className="cw-home-bottom">
      {pet ? (
        <div className="cw-home-dock">
          <div className="cw-home-pet">
            <img
              src={
                greets || (reminder && !cheer) ? PET_SHIP_ART[pet].waving : PET_SHIP_ART[pet].quiet
              }
              alt=""
              width={256}
              height={256}
            />
            {!cheer && reminder}
            {(cheer || greets) && (
              <p key={cheer} className="cw-home-bubble" data-cheer={cheer ? true : undefined}>
                <bdi className="cw-home-bubble-body">
                  {cheer ?? t.greeting.replace("{name}", childName)}
                </bdi>
                <span aria-hidden="true" className="cw-home-bubble-tail" />
              </p>
            )}
          </div>
          {flow.meals && <PetMeals meals={flow.meals} />}
        </div>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-2 tablet:gap-3">
        {streak !== undefined && <Streak days={streak} />}
        <MissionsButton count={count} done={done} onOpen={onMissions} />
      </div>
    </div>
  );
}

/**
 * "Pet meals": beside the pet, the words and "2 / 3" over one bar for each meal. All eaten
 * ("Fed"): the edge and the count turn green.
 */
function PetMeals({ meals }: { meals: Meals }) {
  const { dict } = useI18n();
  const count = `${meals.eaten} / ${meals.total}`;
  return (
    <div className="cw-home-meals" data-fed={meals.eaten >= meals.total || undefined}>
      <p className="cw-home-meals-words">
        <span>{dict.spaceHome.meals}</span>
        <span dir="ltr" className="cw-home-meals-count">
          {count}
        </span>
      </p>
      <span aria-hidden="true" className="cw-home-meals-meter">
        {Array.from({ length: meals.total }, (_, index) => (
          <span key={index} data-eaten={index < meals.eaten || undefined} />
        ))}
      </span>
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
 * the word and the count on coral: "1 / 2" done, or only how many there are.
 */
function MissionsButton({
  count,
  done,
  onOpen,
}: {
  count: number;
  done?: number;
  onOpen: () => void;
}) {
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
        <span
          dir="ltr"
          className="rounded-full bg-[#ff7a59] px-2 text-[13px] leading-[18px] text-[#1a0d05] tablet:px-2.5 tablet:py-0.5 tablet:text-sm tablet:leading-5"
        >
          {done === undefined || count === 0 ? count : `${done} / ${count}`}
        </span>
      </span>
    </button>
  );
}

type MissionsPopupProps = Pick<TodaysCount, "count" | "flow"> & {
  ref: RefObject<HTMLDialogElement | null>;
  /** The bottom bar, drawn over the scrim while the pet says "Great job!". */
  bar: ReactNode;
  children: ReactNode;
};

/**
 * "Today's missions" (Figma section "6 · Mission flow", step 1, "Mission pop-up · centred
 * modal"), opened from the missions button: Glass/Child · Surface in the middle of the screen over
 * the scrim (#08051A at 60%), 404 / 420 / 480px wide, fading and scaling in (0.96 → 1, 240ms). The
 * title, how many missions there are, ✕, and the day's missions. Closed by ✕, Escape or a tap on
 * the scrim. After a Done (steps 3 and 4) the bar comes over the scrim with "Great job!", then the
 * pop-up fades out (400ms) and the pet gets its meal. The dialog is the whole screen, so the bar
 * can be between the scrim and the panel.
 */
export function MissionsPopup({ ref, count, flow, bar, children }: MissionsPopupProps) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const titleId = useId();
  const { cheer } = flow;

  useEffect(() => {
    if (cheer === "meal") ref.current?.close();
  }, [cheer, ref]);

  return (
    <>
      {/* The meal comes when the pop-up is closed; "Great job!" is said inside it. */}
      <p role="status" className="sr-only">
        {cheer === "meal" && flow.ate ? dict.spaceHome.oneMeal : ""}
      </p>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        data-cheer={cheer}
        // A tap on the scrim lands on the dialog itself, outside its content.
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="cw-home-popup m-0 h-dvh max-h-none w-screen max-w-none place-items-center overflow-hidden bg-transparent text-[#f3f0ff] backdrop:bg-[rgb(8_5_26/0.6)] open:grid"
      >
        {cheer === "great" && (
          <div inert className="absolute inset-0">
            {bar}
          </div>
        )}
        <div className="cw-home-popup-panel relative z-10 flex max-h-[calc(100dvh-16px)] w-[min(404px,calc(100%-32px))] flex-col gap-3 overflow-y-auto rounded-[32px] border border-[rgb(255_255_255/0.16)] bg-[rgb(30_22_69/0.96)] p-5 backdrop-blur-xl tablet:w-[420px] tablet:gap-4 tablet:rounded-[36px] tablet:p-7 desktop:w-[480px]">
          <p role="status" className="sr-only">
            {cheer === "great" ? dict.spaceHome.greatJob : ""}
          </p>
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
        </div>
      </dialog>
    </>
  );
}
