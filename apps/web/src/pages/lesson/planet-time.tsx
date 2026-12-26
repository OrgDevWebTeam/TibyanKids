import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { type Pet } from "@/features/pet/pet-choice";
import {
  type Closed,
  type TimedPlanet,
  closedBy,
  onPlanet,
} from "@/features/story/planet-time-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { Celebration } from "./manners-planet";

// The minutes a day the family's plan gives on a planet. While the planet is on the screen the API
// is told every BEAT_MS and adds the time up, also without a limit: Child growth shows it. When it is used up the child finishes the step they
// are on; then the planet says "come back tomorrow".

const BEAT_MS = 20_000;

const StepDone = createContext<() => boolean>(() => false);

/** Says that a step is finished. True: the time is up, and the planet closes now. */
export const useStepDone = () => useContext(StepDone);

type Props = { childId: string; pet: Pet; planet: TimedPlanet };

export function PlanetTime({ children, ...props }: Props & { children: ReactNode }) {
  const { childId, planet } = props;
  const over = useRef<Closed>(undefined);
  const [closed, setClosed] = useState<Closed>();

  useEffect(() => {
    let live = true;
    // Until the first answer; a planet that is not in the plan has no time to count
    let inPlan = true;
    const beat = async () => {
      const session = getSession();
      if (!live || !inPlan || session.status !== "signed-in") return;
      const result = await onPlanet(session.token, childId, planet);
      if (!live || !result.ok) return;
      inPlan = result.data.limitMinutes !== 0;
      over.current = closedBy(result.data);
    };
    const whenVisible = () => {
      if (document.visibilityState === "visible") void beat();
    };
    whenVisible();
    const timer = window.setInterval(whenVisible, BEAT_MS);
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [childId, planet]);

  const stepDone = useCallback(() => {
    if (over.current) setClosed(over.current);
    return over.current !== undefined;
  }, []);

  if (closed) return <TimeUp {...props} closed={closed} />;
  return <StepDone value={stepDone}>{children}</StepDone>;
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
