import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { ClockIcon } from "@/shared/components/sign-in-icons";
import { type Pet } from "@/features/child/utils/pet-choice";
import { clock } from "@/features/child/utils/session-state";
import {
  type Closed,
  type PlanetTime as TimeToday,
  type TimedPlanet,
  closedBy,
  onPlanet,
  secondsLeftOf,
} from "@/features/child/api/planet-time-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { Celebration } from "./manners-planet";

// The minutes a day the family's plan gives on a planet. While the planet is on the screen the API
// is told every BEAT_MS and adds the time up, also without a limit: Child growth shows it. When it
// is used up the child finishes the step they are on; then the planet says "come back tomorrow".
// Each answer has the plan's minutes now, so an admin's change is there with the next one.

const BEAT_MS = 20_000;
/** A longer silence was not on the planet, as in the API (LONGEST_GAP_MS). */
const LONGEST_GAP_MS = 45_000;

const StepDone = createContext<() => boolean>(() => false);

/** Says that a step is finished. True: the time is up, and the planet closes now. */
export const useStepDone = () => useContext(StepDone);

const Today = createContext<TimeToday | undefined>(undefined);

/**
 * The seconds left on this planet today, counted down here between two answers of the API, and only
 * while the planet is on the screen. null: the plan has no limit. undefined: not known yet.
 */
export function useTimeLeft(stopped: boolean): number | null | undefined {
  const today = useContext(Today);
  const [left, setLeft] = useState(() => secondsLeftOf(today));
  const ms = useRef<number>(undefined);

  useEffect(() => {
    const said = secondsLeftOf(today);
    if (typeof said !== "number") {
      ms.current = undefined;
      return setLeft(said);
    }
    // A second more or less is the way to the API: the clock does not jump for it
    if (ms.current === undefined || Math.abs(ms.current - said * 1000) > 2000)
      ms.current = said * 1000;
    let at = Date.now();
    const tick = () => {
      const now = Date.now();
      const gone = now - at;
      at = now;
      if (document.visibilityState === "visible" && gone <= LONGEST_GAP_MS)
        ms.current = Math.max(0, (ms.current ?? 0) - gone);
      setLeft(Math.ceil((ms.current ?? 0) / 1000));
    };
    tick();
    if (stopped) return;
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [today, stopped]);

  return left;
}

/** The last minute: the clock's edge turns yellow. */
const LAST_SECONDS = 60;

/**
 * The time left on this planet today. It runs while the child is here and stops when they leave. A
 * plan without a limit has no clock.
 */
export function PlanetClock({ inline = false }: { inline?: boolean }) {
  const { dict } = useI18n();
  const left = useTimeLeft(false);
  if (typeof left !== "number") return null;
  const classes = ["mp-clock", inline && "is-inline", left <= LAST_SECONDS && "is-warn"];
  return (
    <p className={classes.filter(Boolean).join(" ")}>
      <ClockIcon className="mp-clock-glyph" />
      <span className="sr-only">{dict.quran.timeLeft} </span>
      {clock(left)}
    </p>
  );
}

type Props = { childId: string; pet: Pet; planet: TimedPlanet };

/** `first`: today's time as the page read it before it opened. */
export function PlanetTime({
  children,
  first,
  ...props
}: Props & { children: ReactNode; first?: TimeToday | undefined }) {
  const { childId, planet } = props;
  const over = useRef<Closed>(undefined);
  const [closed, setClosed] = useState<Closed>();
  const [today, setToday] = useState(first);

  useEffect(() => {
    let live = true;
    // Until the first answer; a planet that is not in the plan has no time to count
    let inPlan = true;
    let atTheEnd = 0;
    const beat = async (arrived = false) => {
      const session = getSession();
      if (!live || !inPlan || session.status !== "signed-in") return;
      const result = await onPlanet(session.token, childId, planet, arrived);
      if (!live || !result.ok) return;
      inPlan = result.data.limitMinutes !== 0;
      over.current = closedBy(result.data);
      setToday(result.data);
      // Says it at the end too, so the API knows at once that the time is used up
      window.clearTimeout(atTheEnd);
      const left = secondsLeftOf(result.data);
      if (left && left * 1000 < BEAT_MS)
        atTheEnd = window.setTimeout(whenVisible, left * 1000 + 500);
    };
    const whenVisible = () => {
      if (document.visibilityState === "visible") void beat();
    };
    // The time stands still while the child is away: what is not said yet is said on leaving, and
    // coming back starts from there
    const comeOrGo = () => void beat(document.visibilityState === "visible");
    if (document.visibilityState === "visible") void beat(true);
    const timer = window.setInterval(whenVisible, BEAT_MS);
    document.addEventListener("visibilitychange", comeOrGo);
    return () => {
      whenVisible();
      live = false;
      window.clearInterval(timer);
      window.clearTimeout(atTheEnd);
      document.removeEventListener("visibilitychange", comeOrGo);
    };
  }, [childId, planet]);

  const stepDone = useCallback(() => {
    if (over.current) setClosed(over.current);
    return over.current !== undefined;
  }, []);

  if (closed) return <TimeUp {...props} closed={closed} />;
  return (
    <Today value={today}>
      <StepDone value={stepDone}>{children}</StepDone>
    </Today>
  );
}

/** Today's time on this planet is over, or the family's plan does not have the planet. */
export function TimeUp({ childId, pet, planet, closed }: Props & { closed: Closed }) {
  const { dict } = useI18n();
  const t = dict.planetTime;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <Celebration
      childId={childId}
      pet={pet}
      headingRef={heading}
      planet={planet === "character" ? "manners" : planet}
      title={closed === "plan" ? t.noPlanTitle : t.title}
      summary={closed === "plan" ? t.noPlanBody : t.body}
    />
  );
}
