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
import type { Pet } from "@/features/child/utils/pet-choice";
import "@/features/child/styles/welcome.css";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { flightPath, fly } from "@/features/child/utils/flight";
import { HomeBottom, HomeSky, MissionsPopup, type TodaysCount } from "./home-parts";
import {
  type HomePlanet,
  PLANET_COLOR,
  homePlanet,
  setHomePlanet,
} from "@/features/child/utils/home-world";
import { screenSize, useOrbitScale } from "@/features/child/utils/orbit-size";
import type { Size } from "@/features/child/utils/planet-map";
import type { PlanetProgress } from "@/features/child/utils/planet-progress";
import "./orbit-home.css";
import { OrbitStops, type Flight } from "./orbit-stops";

// The Space home of ages 9–11 (Figma "Child World · 6–8", section "5· home space 9-11"), in Phone
// landscape (844×390), Tablet (1024×768) and Desktop (1440×1024), English and Arabic: the five
// planets drifting on one orbit (orbit-home.css) and the rocket parked on the child's home planet.
// The sky, the bottom bar and the missions pop-up are the map's (home-parts).
//
// A tap on a planet: the orbit stops, the rocket flies there if it was parked elsewhere (1.6s
// along a dashed path, or a fade with reduced motion), the planet is chosen (ring, glow, filled
// tag) and "Continue" opens beside it. The card says the
// child's lesson ("Lesson 3 of 5") and names the planet's mission of today. A planet with nothing
// today says so, and one whose mission has no screen yet says "Soon". A planet that is all done
// keeps a solid ring (Completed).

/** The Continue card's gap after the chosen planet's ring (Phone landscape, Tablet, Desktop). */
const CARD_GAP: Record<Size, number> = { phone: 8, tablet: 12, desktop: 16 };

/** Where the nav bar ends at the top of each size: the card stays under it. */
const NAV_BOTTOM: Record<Size, number> = { phone: 64, tablet: 76, desktop: 88 };

/** What a chosen planet offers today. */
export type PlanetStop = {
  /** Its mission in one line ("Al-Ikhlas · ayah 2", or its title); missing with none today. */
  line?: string;
  /** The lesson the child is on; missing with no lessons, or once all are done. */
  lesson?: { number: number; total: number };
  /** Opens it; missing when it has no screen yet. */
  start?: () => void;
};

type OrbitHomeProps = TodaysCount & {
  childId: string;
  childName: string;
  pet?: Pet;
  /** Days in a row; missing when the API did not say. */
  streak?: number;
  /** Today's missions, the body of the missions pop-up (its heading comes from here). */
  missions: ReactNode;
  /** What the pet says in place of its greeting: the lesson about to start. */
  reminder?: ReactNode;
  stopFor: (planet: HomePlanet) => PlanetStop;
  /** How much of each planet is done: 100 keeps the full ring. */
  progress: PlanetProgress;
};

/** The rocket's size at the front of the orbit ("CW/Brand rocket"), before its scale. */
const ROCKET = { width: 39.38, height: 76.8 };

/** The planets around the sun, for the oldest children. */
export function OrbitHome({
  childId,
  childName,
  pet,
  streak,
  count,
  done,
  flow,
  missions,
  reminder,
  stopFor,
  progress,
}: OrbitHomeProps) {
  const { dict, locale } = useI18n();
  const rtl = locale === "ar";
  const [home, setHome] = useState<HomePlanet>(() => homePlanet(childId));
  const [selected, setSelected] = useState<HomePlanet>();
  const [flight, setFlight] = useState<Flight>();
  const scale = useOrbitScale();
  const stage = useRef<HTMLDivElement>(null);
  const flyer = useRef<HTMLImageElement>(null);
  const popup = useRef<HTMLDialogElement>(null);
  const cardId = useId();

  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function choose(planet: HomePlanet) {
    if (flight) return;
    if (planet === home || reduceMotion()) {
      land(planet);
      return;
    }
    const box = stage.current?.getBoundingClientRect();
    const start = stage.current
      ?.querySelector(`[data-planet="${home}"] .cw-orbit-rocket img`)
      ?.getBoundingClientRect();
    const end = stage.current
      ?.querySelector(`[data-planet="${planet}"] .cw-orbit-rocket-spot`)
      ?.getBoundingClientRect();
    const orbit = stage.current?.querySelector(".cw-orbit-path")?.getBoundingClientRect();
    if (!stage.current || !box || !start || !end || !orbit) {
      land(planet);
      return;
    }
    const centre = (r: DOMRect) => ({
      x: r.left + r.width / 2 - box.left,
      y: r.top + r.height / 2 - box.top,
    });
    // The planets behind are smaller, and so is the rocket by them
    const size = (r: DOMRect) => r.width / (ROCKET.width * scale.rocket);
    setSelected(undefined);
    setFlight({
      to: planet,
      // A long flight stays between the front of the orbit and its back
      d: flightPath(centre(start), centre(end), centre(orbit), orbit.height / 2),
      color: PLANET_COLOR[home],
      start: size(start),
      end: size(end),
    });
  }

  function land(planet: HomePlanet) {
    setFlight(undefined);
    setHome(planet);
    setHomePlanet(childId, planet);
    setSelected(planet);
  }

  // The flight: the rocket follows the path, its nose along it, and lands nose up.
  useEffect(() => {
    if (!flight) return;
    const path = stage.current?.querySelector<SVGPathElement>(".cw-orbit-flight path");
    const rocket = flyer.current;
    if (!path || !rocket) return;
    return fly(
      path,
      rocket,
      () => land(flight.to),
      { angle: 0, scale: flight.start },
      { angle: 0, scale: flight.end },
    );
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

  const bar = (
    <HomeBottom
      childId={childId}
      childName={childName}
      pet={pet}
      streak={streak}
      count={count}
      done={done}
      flow={flow}
      reminder={reminder}
      onMissions={() => popup.current?.showModal()}
    />
  );

  return (
    <main className="absolute inset-0">
      <h1 className="sr-only">{dict.screens.today}</h1>
      <HomeSky orbit />
      {/* A tap on the sky lets go of the chosen planet. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        ref={stage}
        className="cw-orbit-stage"
        data-paused={paused || undefined}
        style={{ "--k": scale.planets } as CSSProperties}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSelected(undefined);
        }}
      >
        <svg
          className="cw-orbit-path"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <ellipse cx="50" cy="50" rx="50" ry="50" />
        </svg>

        {/* Before the planets, so the rocket passes behind the one it leaves or reaches. */}
        {flight && (
          <>
            <svg className="cw-orbit-flight" aria-hidden="true">
              <path d={flight.d} stroke={flight.color} />
            </svg>
            <img
              ref={flyer}
              src={rocketUrl}
              alt=""
              className="cw-orbit-flying"
              style={{
                width: ROCKET.width * scale.rocket,
                height: ROCKET.height * scale.rocket,
              }}
            />
          </>
        )}

        <OrbitStops
          selected={selected}
          flight={flight}
          home={home}
          progress={progress}
          rtl={rtl}
          cardId={cardId}
          setSelected={setSelected}
          choose={choose}
        />

        {selected && !flight && (
          <ContinueCard
            id={cardId}
            planet={selected}
            stage={stage}
            rtl={rtl}
            stop={stopFor(selected)}
          />
        )}
      </div>

      {bar}

      <MissionsPopup ref={popup} count={count} flow={flow} bar={bar}>
        {missions}
      </MissionsPopup>
    </main>
  );
}

const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] backdrop-blur-md text-[#f3f0ff]";

type ContinueCardProps = {
  id: string;
  planet: HomePlanet;
  stage: React.RefObject<HTMLDivElement | null>;
  rtl: boolean;
  stop: PlanetStop;
  /** Places the card in its stage; the orbit's own place when missing (the planet map has its). */
  placeAt?: (card: HTMLDivElement) => CSSProperties | undefined;
};

/** The card beside the chosen planet, with "Continue". */
export function ContinueCard({ id, planet, stage, rtl, stop, placeAt }: ContinueCardProps) {
  // It goes to the other side when there is no room
  const { dict, locale } = useI18n();
  const t = dict.today;
  const home = dict.spaceHome;
  const [place, setPlace] = useState<CSSProperties>({ visibility: "hidden" });
  const card = useRef<HTMLDivElement>(null);
  const { start } = stop;
  // "Lesson 3 of 5 · the letter ث": only where there is something to open.
  const lesson =
    start && stop.lesson
      ? home.lesson
          .replace("{n}", formatNumber(locale, stop.lesson.number))
          .replace("{total}", formatNumber(locale, stop.lesson.total))
      : undefined;
  const line = [lesson, stop.line].filter(Boolean).join(" · ") || undefined;
  const title = home.planetTitle.replace("{name}", home.planets[planet]);

  useLayoutEffect(() => {
    const world = stage.current;
    const self = card.current;
    if (placeAt) {
      const at = self && placeAt(self);
      if (at) setPlace(at);
      return;
    }
    const box = world?.getBoundingClientRect();
    const slot = world?.querySelector(`[data-planet="${planet}"]`);
    const hit = slot?.querySelector(".cw-orbit-hit")?.getBoundingClientRect();
    const point = slot?.getBoundingClientRect();
    if (!world || !self || !box || !hit || !point) return;
    const size = screenSize();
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
  }, [planet, rtl, stage, placeAt]);

  // Once placed (a hidden card takes no focus).
  const placed = place.visibility !== "hidden";
  useEffect(() => {
    if (placed) card.current?.querySelector("button")?.focus();
  }, [placed]);

  return (
    <div
      ref={card}
      id={id}
      className={`cw-orbit-continue flex w-[178px] flex-col items-start gap-1.5 rounded-3xl px-3 pt-2.5 pb-3 tablet:w-[206px] tablet:rounded-[28px] desktop:w-[254px] desktop:gap-2 desktop:px-4 desktop:pt-3.5 desktop:pb-4 ${GLASS}`}
      style={place}
    >
      <p
        className={`hidden w-full truncate text-xl font-bold desktop:block ${rtl ? "leading-8" : "leading-7"}`}
      >
        {title}
      </p>
      <p
        className={`w-full text-[13px] font-medium text-[#a99bdb] tablet:text-base ${
          rtl ? "leading-5 tablet:leading-7" : "leading-[18px] tablet:leading-6"
        } ${line ? "truncate" : ""} ${!line && start ? "desktop:hidden" : ""}`}
      >
        {line ? <bdi>{line}</bdi> : start ? title : t.emptyTitle}
      </p>
      {start ? (
        <button
          type="button"
          onClick={start}
          className={`${buttonClasses("fun")} w-[152px] tablet:w-[180px] desktop:w-[220px]`}
        >
          {home.continue}
        </button>
      ) : (
        line && (
          <span className="rounded-full border border-dashed border-[rgb(255_255_255/0.3)] px-3 py-1 text-sm font-bold text-[#a99bdb]">
            {t.soon}
          </span>
        )
      )}
    </div>
  );
}
