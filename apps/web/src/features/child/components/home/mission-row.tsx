import { buttonClasses } from "@tibyan/ui";
import type { CSSProperties, ReactNode } from "react";
import { useNavigate } from "react-router";
import {
  BookOpenIcon,
  CheckIcon,
  PlayIcon,
  SparklesIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { PLANET_COLOR, domainPlanet, missionPlanet } from "@/features/child/utils/home-world";
import { isDoneForChild } from "@/features/child/utils/mission-flow";
import { type FamilyMission, missionWords } from "@/shared/api/missions-api";
import type { PlanRow } from "@/features/child/utils/plan-rows";
import { useI18n } from "@/shared/i18n/locale-data";
import { missionText, missionStart } from "./today-missions";

type MissionCardProps = {
  title: string;
  subtitle?: string;
  planet?: keyof typeof PLANET_COLOR;
  icon: ReactNode;
  done?: boolean;
  /** The button at the card's end, given the planet's colour; a check mark takes its place. */
  action?: (button: CSSProperties) => ReactNode;
  /** A line under an open mission. */
  note?: string;
};

/**
 * A mission (Figma section "6 · Mission flow", CW/Mission card): Glass/Child · Surface, its art in
 * its planet's colour, the title and the line under it, and its button in the same colour with
 * the Fun button's dark label (#1A1238). Done ("Checked"): the card takes a 12% tint of the colour
 * and the button becomes a 40px check mark.
 */
function MissionCard({ title, subtitle, planet, icon, done, action, note }: MissionCardProps) {
  const { dict } = useI18n();
  // A mission on no planet takes the violet of the design's habit mission.
  const color = planet ? PLANET_COLOR[planet] : "#8b7cf6";
  const button = {
    "--tibyan-fun": color,
    "--tibyan-fun-edge": `color-mix(in srgb, ${color} 80%, #000)`,
  } as CSSProperties;
  return (
    <li
      className="flex flex-col rounded-[20px] border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] p-3 transition-colors duration-300"
      style={
        done
          ? { background: `color-mix(in srgb, ${color} 12%, rgb(255 255 255 / 0.03))` }
          : undefined
      }
    >
      <div className="flex min-h-12 items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-[14px] text-[#1a0d1f]"
          style={{ background: color }}
        >
          {icon}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate leading-6 font-bold text-[#f3f0ff]">
            <bdi>{title}</bdi>
          </span>
          {subtitle && (
            <span className="line-clamp-2 text-sm leading-5 font-medium text-[#a99bdb]">
              <bdi>{subtitle}</bdi>
            </span>
          )}
        </span>
        {done ? (
          <span className="grid size-14 shrink-0 place-items-center">
            <span
              role="img"
              aria-label={dict.today.isDone.replace("{title}", title)}
              className="grid size-10 place-items-center rounded-full text-[#120c2b]"
              style={{ background: color }}
            >
              <CheckIcon className="size-6" />
            </span>
          </span>
        ) : (
          action?.(button)
        )}
      </div>
      {note && !done && (
        <p className="ms-15 mt-2 text-sm leading-5 font-bold" style={{ color }}>
          {note}
        </p>
      )}
    </li>
  );
}

/**
 * A mission of the planner: its button starts it, and it is done when the API says the child
 * finished it. A mission with no screen yet says "Soon".
 */
export function MissionRow({ row }: { row: PlanRow }) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const navigate = useNavigate();
  const { title, subtitle } = missionText(row, locale, t);
  const start = missionStart(row, locale, (path) => void navigate(path));
  let icon = <SparklesIcon className="size-6" />;
  if (row.kind === "ayah" || row.kind === "arabic") icon = <BookOpenIcon className="size-6" />;
  else if (row.type === "story") icon = <PlayIcon className="size-6" />;

  return (
    <MissionCard
      title={title}
      subtitle={subtitle}
      planet={missionPlanet(row)}
      icon={icon}
      done={row.done}
      action={(button) =>
        start ? (
          <button
            type="button"
            onClick={start}
            className={`${buttonClasses("fun")} shrink-0`}
            style={button}
            aria-label={`${t.start}: ${title}`}
          >
            {t.start}
          </button>
        ) : (
          // No screen for this mission yet.
          <span className="shrink-0 rounded-full border border-dashed border-[rgb(255_255_255/0.3)] px-3 py-1 text-sm font-bold text-[#a99bdb]">
            {t.soon}
          </span>
        )
      }
    />
  );
}

/** A real-life mission: its lesson completes it, or the child asks their parent to confirm it. */
export function FamilyMissionRow({
  mission,
  start,
}: {
  mission: FamilyMission;
  start?: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const { title, task } = missionWords(mission, locale);
  const planet = domainPlanet(mission.domain);
  // Where the child does it; Future skills has no planet of its own here
  const place = planet && planet !== "future" ? dict.spaceHome.planets[planet] : null;
  return (
    <MissionCard
      title={title}
      subtitle={task}
      planet={planet}
      icon={planet ? <SparklesIcon className="size-6" /> : <UsersIcon className="size-6" />}
      done={isDoneForChild(mission)}
      note={mission.link ? undefined : [place, t.askParent].filter(Boolean).join(" · ")}
      action={
        start &&
        ((button) => (
          <button
            type="button"
            onClick={start}
            className={`${buttonClasses("fun")} shrink-0`}
            style={button}
            aria-label={`${t.start}: ${title}`}
          >
            {t.start}
          </button>
        ))
      }
    />
  );
}
