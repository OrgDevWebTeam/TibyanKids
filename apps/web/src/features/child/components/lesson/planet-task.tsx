import { Button } from "@tibyan/ui";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import yellowUrl from "@/assets/child/planet-yellow.webp";
import planet6Url from "@/assets/child/planet6.webp";
import roseUrl from "@/assets/dashboard/planet-rose.webp";
import violetUrl from "@/assets/dashboard/planet-blue.webp";
import { type FamilyMission, getPlanetMission, missionWords } from "@/shared/api/missions-api";
import { PET_SHIP_ART, type Pet } from "@/features/child/utils/pet-choice";
import { SpaceBackground } from "@/shared/components/space-background";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { Celebration } from "./manners-planet";
import "./planet-task.css";

// The end of a lesson on four planets (Figma "Child World · 6–8", section "17· Mission after a
// planet (Arabic · Quran · Faith · Manners → XP celebration)"): a real-life task of that planet,
// then the planet's celebration. Continue opens the celebration, and so does a minute's wait. With
// no task to show, the celebration opens at once. The Content Admin writes the tasks.

export type TaskPlanet = "arabic" | "quran" | "faith" | "manners";

const ART: Record<TaskPlanet, string> = {
  arabic: yellowUrl,
  quran: violetUrl,
  faith: roseUrl,
  manners: planet6Url,
};

/** The design moves on by itself after one minute. */
const WAIT_MS = 60_000;
/** A slow answer must not hold the child on an empty sky. */
const ASK_MS = 4000;

type LessonEndProps = Omit<ComponentProps<typeof Celebration>, "headingRef" | "planet"> & {
  planet: TaskPlanet;
  /** The lesson just finished, which can have its own mission. */
  lessonId?: string;
};

/** The end of a lesson: its task, then the celebration. */
export function LessonEnd({ planet, lessonId, ...celebration }: LessonEndProps) {
  const { childId, pet } = celebration;
  /** undefined while the API is asked; null when there is no task, or after it. */
  const [task, setTask] = useState<FamilyMission | null>();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let alive = true;
    const settle = (found: FamilyMission | null) => {
      if (!alive) return;
      alive = false;
      setTask(found);
    };
    const session = getSession();
    if (session.status !== "signed-in") {
      settle(null);
      return;
    }
    const late = setTimeout(() => settle(null), ASK_MS);
    void getPlanetMission(
      session.token,
      childId,
      planet === "manners" ? "character" : planet,
      lessonId,
    ).then((result) => settle(result.ok ? result.data : null));
    return () => {
      alive = false;
      clearTimeout(late);
    };
  }, [childId, planet, lessonId]);

  // Each of the two screens is announced by its heading.
  useEffect(() => {
    if (task !== undefined) heading.current?.focus();
  }, [task]);

  if (task === undefined) {
    return (
      <main className="pt-screen" aria-busy="true">
        <SpaceBackground />
      </main>
    );
  }
  if (task === null) return <Celebration {...celebration} planet={planet} headingRef={heading} />;
  return (
    <PlanetTask
      planet={planet}
      pet={pet}
      task={task}
      headingRef={heading}
      onContinue={() => setTask(null)}
    />
  );
}

type PlanetTaskProps = {
  planet: TaskPlanet;
  pet: Pet;
  task: FamilyMission;
  headingRef: ComponentProps<"h1">["ref"];
  onContinue: () => void;
};

/** The family task that belongs to the lesson. */
function PlanetTask({ planet, pet, task, headingRef, onContinue }: PlanetTaskProps) {
  const { dict, locale } = useI18n();
  const t = dict.planetTask;
  const words = missionWords(task, locale);
  const goOn = useRef(onContinue);
  goOn.current = onContinue;

  useEffect(() => {
    const wait = setTimeout(() => goOn.current(), WAIT_MS);
    return () => clearTimeout(wait);
  }, []);

  return (
    <main className="pt-screen">
      <SpaceBackground />
      <div className="pt-row">
        <section className="pt-card">
          <p className="pt-kind">
            <img src={ART[planet]} alt="" className="pt-planet" />
            {t.kind[planet]}
          </p>
          <h1 ref={headingRef} tabIndex={-1} dir="auto" className="pt-title">
            {words.title}
          </h1>
          {words.task && (
            <p dir="auto" className="pt-text">
              {words.task}
            </p>
          )}
          <Button variant="fun" className="pt-continue" onClick={onContinue}>
            {t.continue}
          </Button>
        </section>
        <div className="pt-pet">
          <p className="pt-bubble">
            {t.letsDoIt}
            <span aria-hidden="true" className="pt-bubble-tail" />
          </p>
          <img src={PET_SHIP_ART[pet].quiet} alt="" className="pt-ship" />
        </div>
      </div>
    </main>
  );
}
