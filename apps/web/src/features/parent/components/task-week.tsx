import type { ReactNode } from "react";
import { fill } from "@/shared/utils/auth-rules";
import {
  BookOpenIcon,
  CheckIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
  HeartIcon,
  PlayIcon,
  TargetIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { DOMAIN, domainColours } from "@/features/parent/utils/growth-cards";
import type { WeekDay } from "@/features/parent/utils/mission-week";
import type { WeeklyValue } from "@/shared/api/missions-api";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// Family tasks (Figma "Parent Dashboard", section 2), with the parent's observation (P03,
// FR-FAM-002): how a family task works, then today's timeline (today's progress, observations
// still open from earlier days, today's tasks) with the rail beside it ("This week" and "How
// observations help"). Missions are open all day, two a day (Ola). The week switcher goes back a
// week at a time (#167); another week lists its own missions. This week's value (#178) heads the
// rail on this week only (Osama, 14/12). Under the child's tasks is "Recommended actions": the
// family tasks suggested to the parents that day (Mohammad, 25/12), which count in none of the
// progress, and the last weekly report's ideas.

// Card: card/radius, border/subtle, 24px padding, Elevation/1.
export const CARD =
  "rounded-button border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

// The switcher's pills (Figma "Pill · chevron-left"): 48px, a 1.5px border/default ring, no fill,
// and a 20px chevron in primary.
const PILL = `grid size-12 shrink-0 place-items-center rounded-full border-[1.5px] border-[var(--tibyan-border)] text-primary transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:text-ink-disabled disabled:hover:bg-transparent ${FOCUS_RING}`;

/**
 * The week switcher (Figma "Date switcher", 8px gap): the pills around the week in Label (16/24
 * bold). Next stops at this week, since later weeks have no missions yet.
 */
export function WeekSwitcher({
  label,
  canGoNext,
  onPrevious,
  onNext,
}: {
  label: string;
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const t = useI18n().dict.familyTasks.week;

  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label={t.previous} onClick={onPrevious} className={PILL}>
        <ChevronBackIcon />
      </button>
      <p aria-live="polite" className="leading-6 font-bold whitespace-nowrap text-ink">
        {label}
      </p>
      <button
        type="button"
        aria-label={t.next}
        disabled={!canGoNext}
        onClick={onNext}
        className={PILL}
      >
        <ChevronForwardIcon />
      </button>
    </div>
  );
}

/**
 * The rail's "This week's value" (#178): a heart, the value, and how many of its missions were done
 * in a Manners (coral) chip, with the line under the name when the API sends one.
 */
export function ValueCard({ value }: { value: WeeklyValue }) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks.value;
  const name = value.name[locale];
  // "3 of 5 generosity missions"; in Arabic "3 من 5 مهام للكرم" (لـ + الكرم is written للكرم).
  const forValue =
    locale === "ar"
      ? name.startsWith("ال")
        ? `لل${name.slice(2)}`
        : `لـ${name}`
      : name.toLocaleLowerCase("en");
  const chip = plural(locale, value.total, t.missions)
    .replace("{done}", formatNumber(locale, value.done))
    .replace("{value}", forValue);

  return (
    <section
      aria-labelledby="week-value"
      className={`flex flex-col gap-4 ${CARD} ${DOMAIN}`}
      style={domainColours("character")}
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-link">
        <HeartIcon />
      </span>
      <h2 id="week-value" className="text-lg leading-6 font-bold text-ink">
        {fill(t.title, { value: name })}
      </h2>
      {value.description && (
        <p className="text-sm leading-5 font-medium text-ink-muted">{value.description[locale]}</p>
      )}
      <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-[var(--growth-tint)] px-3 py-1 text-caption leading-none font-extrabold text-[var(--growth-text)]">
        <HeartIcon className="size-4 shrink-0" />
        {chip}
      </span>
    </section>
  );
}

/**
 * The rail's "This week" (Figma: a card, 24px padding, 16px gap, H6 heading): the week's days in
 * 36px circles, each over its initial in Caption (12px between), in seven equal columns so they
 * fit the 340px rail and a 360px phone (fixed 8px gaps ran 10px out of the card). Today is ringed in
 * primary with how many of its missions are answered, a day all answered has a success check, and
 * a day without missions a dash. A day partly answered (not drawn in the design) shows its count.
 */
export function WeekCard({ title, days }: { title: string; days: WeekDay[] }) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks.week;

  return (
    <section aria-labelledby="week-days" className={`flex flex-col gap-4 ${CARD}`}>
      <h2 id="week-days" className="leading-[22px] font-bold text-ink">
        {title}
      </h2>
      <ol className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const name = formatDate(locale, day.date, { weekday: "long" });
          const count = `${formatNumber(locale, day.done)}/${formatNumber(locale, day.total)}`;
          let text = fill(t.none, { day: name });
          if (day.total > 0 && day.done === day.total) text = fill(t.done, { day: name });
          else if (day.total > 0) {
            text = fill(t.partial, {
              day: name,
              done: formatNumber(locale, day.done),
              total: formatNumber(locale, day.total),
            });
          }
          let mark: ReactNode = "–";
          let look = "bg-raised text-ink-muted";
          if (day.state === "today") {
            mark = day.total > 0 ? count : "–";
            look = "border-2 border-primary bg-secondary text-link";
          } else if (day.state === "done") {
            mark = <CheckIcon className="size-4 shrink-0" />;
            look = "bg-success-tint text-success";
          } else if (day.state === "partial") {
            mark = count;
            look = "bg-secondary text-link";
          }

          return (
            <li key={day.date.getTime()} className="flex flex-col items-center gap-3">
              <span
                aria-hidden="true"
                className={`grid size-9 place-items-center rounded-full text-sm leading-5 font-medium ${look}`}
              >
                {mark}
              </span>
              <span aria-hidden="true" className="text-sm leading-5 font-medium text-ink-muted">
                {formatDate(locale, day.date, { weekday: "narrow" })}
              </span>
              <span className="sr-only">{text}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** How a family task works: story, decision, concept, then the real-life mission. */
export function ValueLoop() {
  const { dict } = useI18n();
  const t = dict.familyTasks.loop;
  const steps: { icon: ReactNode; label: string }[] = [
    { icon: <PlayIcon />, label: t.story },
    { icon: <TargetIcon />, label: t.decision },
    { icon: <BookOpenIcon />, label: t.concept },
    { icon: <HeartIcon />, label: t.mission },
  ];

  return (
    <section aria-labelledby="value-loop" className={`@container flex flex-col gap-4 ${CARD}`}>
      <h2 id="value-loop" className="leading-6 font-bold text-ink">
        {t.title}
      </h2>
      {/* A card 768px wide or more: the steps across it, a chevron halfway between each two.
          Narrower (phones, tablets, a narrow window): a list, one step under the other, without
          chevrons, so no step runs out of the card. */}
      <ol className="flex flex-col gap-4 @3xl:flex-row @3xl:items-center">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className={`flex min-w-0 items-center gap-2 ${index > 0 ? "@3xl:flex-1" : ""}`}
          >
            {index > 0 && (
              <span aria-hidden="true" className="hidden flex-1 justify-center @3xl:flex">
                <ChevronForwardIcon className="size-5 shrink-0 text-primary" />
              </span>
            )}
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-link">
              {step.icon}
            </span>
            <span className="min-w-0 leading-6 font-bold text-ink">{step.label}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
