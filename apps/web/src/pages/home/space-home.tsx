import { buttonClasses } from "@tibyan/ui";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import rocketUrl from "@/assets/home/rocket.webp";
import { CloseIcon, ListChecksIcon } from "@/features/dashboard/dashboard-icons";
import { PET_SHIP_ART, type Pet } from "@/features/pet/pet-choice";
import { type PlanetName, PlanetArt } from "@/features/placement/planet-art";
import "@/features/placement/welcome.css";
import { type PlanRow } from "@/features/today/plan-rows";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { flightPath, standardEasing } from "./flight";
import {
  HOME_PLANETS,
  PLANET_COLOR,
  homePlanet,
  planetMissions,
  setHomePlanet,
  takeFirstVisit,
} from "./home-world";
import "./space-home.css";

// The Space home (Figma "Child World · 6–8", section "5· Revised home space"), in Phone landscape
// (844×390), Tablet (1024×768) and Desktop (1440×1024), English and Arabic: the five planets
// drifting on their orbit (space-home.css), the rocket parked on the child's home planet, the pet
// in its ship at the bottom start, and the missions button at the bottom end, which opens today's
// missions in a pop-up (section "6 · Mission flow", step 1).
//
// A tap on a planet: the orbit stops, the rocket flies there if it was parked elsewhere (1.6s
// along a dashed path, or a fade with reduced motion), the planet is chosen (ring, glow, filled
// tag) and "Continue" opens beside it with the planet's first mission today. The design's
// "Lesson 3 of 5" has no API, so the card names the mission. A planet with nothing today says so,
// and one whose mission has no screen yet says "Soon". The rocket's planet and the first visit's
// greeting are kept on this device (home-world). The XP, level, bell, streak and pet meals of the
// frames come with their APIs.

/** The planets' places: 72° apart, clockwise from the front of the orbit (90°). */
const BASE_ANGLE: Record<PlanetName, number> = {
  arabic: 90,
  manners: 162,
  faith: 234,
  quran: 306,
  future: 18,
};

const FLIGHT_MS = 1600;

type Size = "phone" | "tablet" | "desktop";

/** The Continue card's gap after the chosen planet's ring (Phone landscape, Tablet, Desktop). */
const CARD_GAP: Record<Size, number> = { phone: 8, tablet: 12, desktop: 16 };

/** Where the nav bar ends at the top of each size: the card stays under it. */
const NAV_BOTTOM: Record<Size, number> = { phone: 64, tablet: 76, desktop: 88 };

type SpaceHomeProps = {
  childId: string;
  childName: string;
  pet?: Pet;
  rows: readonly PlanRow[];
  /** What a mission opens: a function to start it, or undefined when it has no screen yet. */
  startFor: (row: PlanRow) => (() => void) | undefined;
  /** How a mission reads in one line ("Al-Ikhlas · ayah 2", or its title). */
  lineFor: (row: PlanRow) => string;
  /** Today's missions, the body of the missions pop-up (its heading comes from here). */
  missions: ReactNode;
};

type Flight = { from: PlanetName; to: PlanetName; d: string; color: string };

export function SpaceHome({
  childId,
  childName,
  pet,
  rows,
  startFor,
  lineFor,
  missions,
}: SpaceHomeProps) {
  const { dict, locale } = useI18n();
  const t = dict.spaceHome;
  const rtl = locale === "ar";
  const words = dict.placement.welcome.words;
  const [home, setHome] = useState<PlanetName>(() => homePlanet(childId));
  const [selected, setSelected] = useState<PlanetName>();
  const [flight, setFlight] = useState<Flight>();
  const [firstVisit] = useState(() => takeFirstVisit(childId));
  const stage = useRef<HTMLDivElement>(null);
  const flyer = useRef<HTMLImageElement>(null);
  const popup = useRef<HTMLDialogElement>(null);
  const cardId = useId();

  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function choose(planet: PlanetName) {
    if (flight) return;
    if (planet === home || reduceMotion()) {
      land(planet);
      return;
    }
    const box = stage.current?.getBoundingClientRect();
    const start = stage.current
      ?.querySelector(`[data-planet="${home}"] .cw-home-rocket img`)
      ?.getBoundingClientRect();
    const end = stage.current
      ?.querySelector(`[data-planet="${planet}"] .cw-home-rocket-spot`)
      ?.getBoundingClientRect();
    if (!box || !start || !end) {
      land(planet);
      return;
    }
    const centre = (r: DOMRect) => ({
      x: r.left + r.width / 2 - box.left,
      y: r.top + r.height / 2 - box.top,
    });
    const d = flightPath(centre(start), centre(end), { x: box.width / 2, y: box.height / 2 });
    setSelected(undefined);
    setFlight({ from: home, to: planet, d, color: PLANET_COLOR[home] });
  }

  function land(planet: PlanetName) {
    setFlight(undefined);
    setHome(planet);
    setHomePlanet(childId, planet);
    setSelected(planet);
  }

  // The flight: the rocket follows the path, its nose along it.
  useEffect(() => {
    if (!flight) return;
    const path = stage.current?.querySelector<SVGPathElement>(".cw-home-flight path");
    const rocket = flyer.current;
    if (!path || !rocket) return;
    const length = path.getTotalLength();
    let frame = 0;
    let begin: number | undefined;
    const step = (now: number) => {
      begin ??= now;
      const progress = Math.min(1, (now - begin) / FLIGHT_MS);
      const at = length * standardEasing(progress);
      const point = path.getPointAtLength(at);
      const ahead = path.getPointAtLength(Math.min(length, at + 1));
      const behind = path.getPointAtLength(Math.max(0, at - 1));
      const angle = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI + 90;
      rocket.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) rotate(${angle}deg)`;
      if (progress < 1) frame = requestAnimationFrame(step);
      else land(flight.to);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // land only changes state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight]);

  // Escape lets go of the chosen planet, and focus goes back to it.
  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || popup.current?.open) return;
      const planet = selected;
      setSelected(undefined);
      stage.current?.querySelector<HTMLButtonElement>(`[data-planet="${planet}"] button`)?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected]);

  const paused = Boolean(selected || flight);
  const flyingSize = { width: 39.38, height: 76.8 };

  return (
    <main className="absolute inset-0">
      <h1 className="sr-only">{dict.screens.today}</h1>
      {/* A tap on the sky lets go of the chosen planet. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        ref={stage}
        className="cw-home-stage"
        data-paused={paused || undefined}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSelected(undefined);
        }}
      >
        <svg
          className="cw-home-orbit"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <ellipse cx="50" cy="50" rx="50" ry="50" />
        </svg>

        <ul aria-label={t.planetsLabel} className="contents">
          {HOME_PLANETS.map((planet) => {
            const isSelected = selected === planet;
            const isTarget = flight?.to === planet;
            const parked = home === planet && !flight;
            return (
              <li
                key={planet}
                data-planet={planet}
                data-selected={isSelected || undefined}
                data-target={isTarget || undefined}
                className="cw-home-planet"
                style={
                  {
                    "--base": `${BASE_ANGLE[planet]}deg`,
                    "--color": PLANET_COLOR[planet],
                  } as CSSProperties
                }
              >
                {(isSelected || isTarget) && (
                  <>
                    <span aria-hidden="true" className="cw-home-glow" />
                    <span aria-hidden="true" className="cw-home-ring" />
                  </>
                )}
                <span aria-hidden="true" className="cw-home-art">
                  <PlanetArt
                    planet={planet}
                    rtl={rtl}
                    glow={PLANET_COLOR[planet]}
                    words={planet === "future" ? undefined : words[planet]}
                  />
                </span>
                <span className="cw-home-tag">
                  <span aria-hidden="true" className="cw-home-tag-dot" />
                  {t.planets[planet]}
                </span>
                <span aria-hidden="true" className="cw-home-rocket-spot" />
                {parked && (
                  <span aria-hidden="true" className="cw-home-rocket">
                    <span className="cw-home-rocket-pad" />
                    <img src={rocketUrl} alt="" width={96} height={186} />
                  </span>
                )}
                <button
                  type="button"
                  className="cw-home-hit"
                  aria-label={t.planets[planet]}
                  aria-expanded={isSelected}
                  aria-controls={isSelected ? cardId : undefined}
                  onClick={() => (isSelected ? setSelected(undefined) : choose(planet))}
                />
              </li>
            );
          })}
        </ul>

        {flight && (
          <>
            <svg className="cw-home-flight" aria-hidden="true">
              <path d={flight.d} stroke={flight.color} />
            </svg>
            <img
              ref={flyer}
              src={rocketUrl}
              alt=""
              className="cw-home-flying"
              style={{
                width: `calc(${flyingSize.width}px * var(--rocket-k))`,
                height: `calc(${flyingSize.height}px * var(--rocket-k))`,
              }}
            />
          </>
        )}

        {selected && !flight && (
          <ContinueCard
            id={cardId}
            planet={selected}
            stage={stage}
            rtl={rtl}
            rows={planetMissions(rows, selected)}
            startFor={startFor}
            lineFor={lineFor}
          />
        )}
      </div>

      <div className="cw-home-bottom">
        {pet ? (
          <div className="cw-home-pet">
            <img
              src={firstVisit ? PET_SHIP_ART[pet].waving : PET_SHIP_ART[pet].quiet}
              alt=""
              width={256}
              height={256}
            />
            {firstVisit && (
              <p className="cw-home-bubble">
                <bdi className="cw-home-bubble-body">{t.greeting.replace("{name}", childName)}</bdi>
                <span aria-hidden="true" className="cw-home-bubble-tail" />
              </p>
            )}
          </div>
        ) : (
          <span />
        )}
        <MissionsButton count={rows.length} onOpen={() => popup.current?.showModal()} />
      </div>

      <MissionsPopup ref={popup} count={rows.length}>
        {missions}
      </MissionsPopup>
    </main>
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

type ContinueCardProps = {
  id: string;
  planet: PlanetName;
  stage: React.RefObject<HTMLDivElement | null>;
  rtl: boolean;
  rows: PlanRow[];
  startFor: SpaceHomeProps["startFor"];
  lineFor: SpaceHomeProps["lineFor"];
};

/**
 * "Continue (appears beside the tapped planet)": Glass/Child · Surface, 178 / 206 / 254px wide
 * (Phone landscape, Tablet, Desktop), 8 / 12 / 16px after the chosen planet's ring: on its right,
 * or on its left in Arabic, where it covers the rocket's edge as in the AR frames. When there is
 * no room it goes to the other side (past the rocket in English). Its top is 100px (phone) or
 * 20px (tablet) above the planet's place on the orbit; on desktops it is centred 2px under it.
 * On desktops the planet's name is its title. The line and a Fun "Continue" button (152 / 180 /
 * 220px); focus goes to the button. Offsets are desktop px, scaled with the planet.
 */
function ContinueCard({ id, planet, stage, rtl, rows, startFor, lineFor }: ContinueCardProps) {
  const { dict } = useI18n();
  const t = dict.today;
  const home = dict.spaceHome;
  const [place, setPlace] = useState<CSSProperties>({ visibility: "hidden" });
  const card = useRef<HTMLDivElement>(null);
  const mission = rows[0];
  const start = mission ? startFor(mission) : undefined;

  useLayoutEffect(() => {
    const world = stage.current;
    const self = card.current;
    const box = world?.getBoundingClientRect();
    const slot = world?.querySelector(`[data-planet="${planet}"]`);
    const hit = slot?.querySelector(".cw-home-hit")?.getBoundingClientRect();
    const point = slot?.getBoundingClientRect();
    if (!world || !self || !box || !hit || !point) return;
    const k = Number(getComputedStyle(world).getPropertyValue("--k"));
    const size: Size = k >= 1 ? "desktop" : k > 0.75 ? "tablet" : "phone";
    // The planet's scale: the size's and its depth on the orbit.
    const scale = hit.width / 156;
    const x = point.left - box.left;
    const y = point.top - box.top;
    const width = self.offsetWidth;
    const height = self.offsetHeight;
    const gap = CARD_GAP[size];
    // Past the ring (96px from the centre), or on the left past the rocket (127.5px).
    const right = x + 96 * scale + gap;
    const leftOfRing = x - 96 * scale - gap - width;
    const leftOfRocket = x - 127.5 * scale - gap - width;
    const [after, before] = rtl ? [leftOfRing, right] : [right, leftOfRocket];
    const fits = (at: number) => at >= 16 && at + width <= box.width - 16;
    const top =
      size === "desktop" ? y + 2 * scale - height / 2 : y - (size === "tablet" ? 24 : 150) * scale;
    setPlace({
      left: fits(after) ? after : before,
      top: Math.max(NAV_BOTTOM[size] + 8, Math.min(top, box.height - height - 8)),
    });
  }, [planet, rtl, stage]);

  // Once placed (a hidden card takes no focus).
  const placed = place.visibility !== "hidden";
  useEffect(() => {
    if (placed) card.current?.querySelector("button")?.focus();
  }, [placed]);

  return (
    <div
      ref={card}
      id={id}
      className={`cw-home-continue flex w-[178px] flex-col items-start gap-1.5 rounded-3xl px-3 pt-2.5 pb-3 tablet:w-[206px] tablet:rounded-[28px] desktop:w-[254px] desktop:gap-2 desktop:px-4 desktop:pt-3.5 desktop:pb-4 ${GLASS}`}
      style={place}
    >
      <p
        className={`hidden w-full truncate text-xl font-bold desktop:block ${rtl ? "leading-8" : "leading-7"}`}
      >
        {home.planetTitle.replace("{name}", home.planets[planet])}
      </p>
      <p
        className={`w-full text-[13px] font-medium text-[#a99bdb] tablet:text-base ${
          rtl ? "leading-5 tablet:leading-7" : "leading-[18px] tablet:leading-6"
        } ${mission ? "truncate" : ""}`}
      >
        {mission ? <bdi>{lineFor(mission)}</bdi> : t.emptyTitle}
      </p>
      {mission &&
        (start ? (
          <button
            type="button"
            onClick={start}
            className={`${buttonClasses("fun")} w-[152px] tablet:w-[180px] desktop:w-[220px]`}
          >
            {home.continue}
          </button>
        ) : (
          <span className="rounded-full border border-dashed border-[rgb(255_255_255/0.3)] px-3 py-1 text-sm font-bold text-[#a99bdb]">
            {t.soon}
          </span>
        ))}
    </div>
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
function MissionsPopup({ ref, count, children }: MissionsPopupProps) {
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
