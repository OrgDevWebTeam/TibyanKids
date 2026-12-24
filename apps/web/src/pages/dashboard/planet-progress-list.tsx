import { Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { planetImage } from "@/features/placement/planet-art";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { HOME_PLANETS, PLANET_COLOR } from "@/pages/home/home-world";
import { type PlanetSteps, loadPlanetSteps, stepsPercent } from "@/pages/home/planet-progress";

// How far the child is on the five learning planets, for the parent: on the dashboard's Status at a
// glance and on Child growth (Osama, 24/12; no frame in the design). The numbers are the child's own,
// the ones the rings of their journey map show.

/** `null`: no planet could be read. */
type State = PlanetSteps | null | undefined;

/** The child's steps on each planet; undefined while they load. */
export function usePlanetSteps(childId: string): State {
  const [steps, setSteps] = useState<State>();
  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    setSteps(undefined);
    void loadPlanetSteps(session.token, childId).then((result) => {
      if (live) setSteps(Object.keys(result).length > 0 ? result : null);
    });
    return () => {
      live = false;
    };
  }, [childId]);
  return steps;
}

/** How many planets the child has learned on. */
export function startedPlanets(steps: State): number {
  return steps ? Object.values(steps).filter(({ done }) => done > 0).length : 0;
}

/** One planet a cell: its picture, its name, its percentage and a bar in its colour. */
export function PlanetProgressList({ steps }: { steps: State }) {
  const { dict } = useI18n();
  const t = dict.dashboard.planetProgress;
  if (steps === undefined) {
    return (
      <div role="status">
        <span className="sr-only">{t.loading}</span>
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }
  if (steps === null) return <p className="leading-6 font-medium text-ink-muted">{t.failed}</p>;
  return (
    <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-5">
      {HOME_PLANETS.map((planet) => {
        const count = steps[planet];
        // A planet the API did not answer for is left out: it is not "Not started"
        if (!count) return null;
        const name = dict.spaceHome.planets[planet];
        const percent = stepsPercent(count);
        const text = count.items === 0 ? t.empty : count.done === 0 ? t.notStarted : `${percent}%`;
        return (
          <li key={planet} className="flex items-center gap-3">
            <img
              src={planetImage(planet === "story" ? "future" : planet)}
              alt=""
              width={40}
              height={40}
              className="size-10 shrink-0 object-contain"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="leading-6 font-bold text-ink">{name}</span>
              <div
                role="meter"
                aria-label={t.meter.replace("{planet}", name)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-valuetext={text}
                className="h-2 overflow-hidden rounded-full bg-line"
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${percent}%`, background: PLANET_COLOR[planet] }}
                />
              </div>
              <span className="text-sm leading-5 font-medium text-ink-muted">{text}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
