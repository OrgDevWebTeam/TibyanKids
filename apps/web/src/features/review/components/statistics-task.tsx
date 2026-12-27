import { useState } from "react";
import { Link } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import { CircleCheckIcon, TriangleAlertIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useList, panel, link } from "./controls";
import { separator } from "./moderation-list";
import {
  keys,
  type Key,
  type Outcomes,
  type Task,
  type Answer,
  type Filters,
  topOf,
} from "./statistics-types";
import { colors, ICONS, percent, Chart, Notes } from "./statistics-chart";
import { meta } from "./statistics-row";

type One = { task: Task; total: number; outcomes: Outcomes; answers: Answer[]; timeZone: string };

/** The answers of one task, by choice and by day. */
export function TaskAnswers({ id, filters }: { id: string; filters: Filters }) {
  const range = new URLSearchParams(
    Object.entries({ from: filters.from, to: filters.to }).filter(([, v]) => v),
  ).toString();
  const { data, t, placeholder } = useList<One>(
    "mission-statistics/" + id + (range ? "?" + range : ""),
  );
  const { locale } = useI18n();
  const [chart, setChart] = useState<"donut" | "columns">("donut");
  const [open, setOpen] = useState<Key>();
  const back = (
    <Link className={link} to="." state={{ filters }}>
      {t.stats}
    </Link>
  );
  if (!data)
    return (
      <>
        <div className="text-sm">{back}</div>
        {placeholder}
      </>
    );
  const { task, total, outcomes } = data;
  const top = topOf(outcomes, total);
  const chosen = open ?? top ?? "independent";
  const level = task.level ? t[task.level as keyof typeof t] : t.allLevels;
  const day = (value: string) =>
    formatDate(locale, new Date(value + "T12:00:00Z"), {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const period =
    filters.from || filters.to
      ? [filters.from && day(filters.from), filters.to && day(filters.to)]
          .filter(Boolean)
          .join(" – ")
      : t.allTime;
  return (
    <>
      <header>
        <p className="text-sm">
          {back}
          {locale === "ar" ? " ‹ " : " › "}
          <bdi>{task.code ?? task.title}</bdi>
        </p>
        <h1 className="my-2 text-3xl font-bold [overflow-wrap:anywhere]">{task.title}</h1>
        <p className="text-sm text-ink-muted">{[meta(task, t), period].join(" · ")}</p>
      </header>
      {top === "not_observed" && (
        <div className="flex items-start gap-3 rounded-[20px] border border-amber-400 bg-amber-500/10 p-4">
          <TriangleAlertIcon className="mt-0.5 size-6 shrink-0 text-amber-600 dark:text-amber-300" />
          <div>
            <p className="font-bold text-amber-800 dark:text-amber-200">{t.notYetMost}</p>
            <p className="text-sm">
              {t.notYetBody
                .replace("{count}", formatNumber(locale, outcomes.not_observed.count))
                .replace("{total}", formatNumber(locale, total))
                .replace("{level}", level)}
            </p>
          </div>
        </div>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className={panel + " grid gap-4"} aria-labelledby="how-it-went">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="how-it-went" className="text-xl font-bold">
                {t.howItWent}
              </h2>
              <p className="text-sm text-ink-muted">
                {t.shareOf.replace("{total}", formatNumber(locale, total))}
              </p>
            </div>
            <div role="group" aria-label={t.chartType} className="flex gap-1">
              {(["donut", "columns"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={chart === kind}
                  onClick={() => setChart(kind)}
                  className={
                    "rounded-full border border-line px-4 py-2 text-sm font-bold aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-primary " +
                    FOCUS_RING
                  }
                >
                  {t[kind]}
                </button>
              ))}
            </div>
          </div>
          {total ? <Chart kind={chart} total={total} outcomes={outcomes} /> : <p>{t.noAnswers}</p>}
        </section>
        <section className={panel + " grid gap-3"} aria-labelledby="answers">
          <h2 id="answers" className="text-xl font-bold">
            {t.answersHeading}
          </h2>
          <p className="text-sm text-ink-muted">{t.answersHint}</p>
          {keys.map((key, i) => {
            const Icon = ICONS[key];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={chosen === key}
                onClick={() => setOpen(key)}
                className={
                  "grid gap-2 rounded-control p-3 text-start hover:bg-surface-muted aria-pressed:bg-secondary " +
                  FOCUS_RING
                }
              >
                <span className="flex items-center justify-between gap-3 font-bold">
                  <span className="flex items-center gap-2">
                    <span style={{ color: colors[i] }}>
                      <Icon className="size-5" />
                    </span>
                    {t[key]}
                  </span>
                  <span>
                    {formatNumber(locale, outcomes[key].count) +
                      separator +
                      percent(locale, outcomes[key].percent)}
                  </span>
                </span>
                <span aria-hidden className="h-2 overflow-hidden rounded-full bg-background">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: (outcomes[key].percent ?? 0) + "%",
                      backgroundColor: colors[i],
                    }}
                  />
                </span>
                {key === top && (
                  <span className="flex items-center gap-1 text-xs text-ink-muted">
                    <CircleCheckIcon className="size-3.5" />
                    {t.mostChosen}
                  </span>
                )}
              </button>
            );
          })}
          <p className="flex justify-between border-t border-line pt-3 text-sm">
            <span className="text-ink-muted">{t.total}</span>
            <strong>{formatNumber(locale, total)}</strong>
          </p>
        </section>
      </div>
      <Notes
        answers={data.answers.filter((answer) => answer.status === chosen)}
        status={chosen}
        timeZone={data.timeZone}
      />
    </>
  );
}
