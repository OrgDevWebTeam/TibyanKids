import { useState } from "react";
import { Link, useLocation } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import {
  BellIcon,
  ClockIcon,
  CircleCheckIcon,
  SearchIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import {
  useList,
  Select,
  Empty,
  field,
  panel,
  link,
  levels,
  rowButton,
  sub,
  type Domain,
} from "./controls";
import { separator } from "./moderation-list";

// Task statistics: how parents answered "How did it go?" after each task (on their own, after a
// reminder, not yet), as each task's share of parents. View opens one task: the donut or the columns,
// and under each answer the parents' notes with their name and account id.

export const keys = ["independent", "reminder", "not_observed"] as const;
type Key = (typeof keys)[number];
/** On their own, after a reminder, not yet: the design's green, amber and purple. */
export const colors = ["#34d399", "#fbbf24", "#8b7cf6"];
const ICONS = { independent: SparklesIcon, reminder: BellIcon, not_observed: ClockIcon };

type Outcomes = Record<Key, { count: number; percent: number | null }>;
type Task = {
  id: string;
  code: string | null;
  title: string;
  /** None for a family task. */
  domain?: Domain | null;
  level: string | null;
  codes: string[];
  total: number;
  outcomes: Outcomes;
};
type Data = { items: Task[]; timeZone: string };
type Answer = {
  id: string;
  status: Key;
  note: string | null;
  additionalNote: string | null;
  at: string;
  parent: { id: string; name: string | null } | null;
};
type One = { task: Task; total: number; outcomes: Outcomes; answers: Answer[]; timeZone: string };

const SORTS = {
  not_observed: "not_observed",
  independent: "independent",
  reminder: "reminder",
  total: "total",
};
type Filters = { q: string; level: string; from: string; to: string; sort: keyof typeof SORTS };
const initial: Filters = { q: "", level: "", from: "", to: "", sort: "not_observed" };

/** The answer most parents chose, or null with no answers. */
export const topOf = (outcomes: Outcomes, total: number): Key | null =>
  total
    ? keys.reduce((best, key) => (outcomes[key].count > outcomes[best].count ? key : best))
    : null;

const query = (filters: Filters) =>
  new URLSearchParams(
    Object.entries({ ...filters, order: "desc" }).filter(([, value]) => value),
  ).toString();

export function Statistics() {
  const state = useLocation().state as { task?: string; filters?: Filters } | null;
  return state?.task ? (
    <TaskAnswers key={state.task} id={state.task} filters={state.filters ?? initial} />
  ) : (
    <TaskList start={state?.filters ?? initial} />
  );
}

function TaskList({ start }: { start: Filters }) {
  const [filters, setFilters] = useState(start);
  const invalid = !!filters.from && !!filters.to && filters.from > filters.to;
  const [asked, setAsked] = useState(start);
  if (!invalid && asked !== filters && query(asked) !== query(filters)) setAsked(filters);
  const { data, t, placeholder } = useList<Data>("mission-statistics?" + query(asked));
  const { locale } = useI18n();
  const change = (key: keyof Filters) => (value: string) =>
    setFilters((now) => ({ ...now, [key]: value }));
  const answers = data?.items.reduce((sum, item) => sum + item.total, 0) ?? 0;

  return (
    <>
      <header>
        <h1 className="text-3xl font-bold">{t.stats}</h1>
        <p className="text-sm text-ink-muted">{t.statsIntro}</p>
      </header>
      <div className={panel + " grid gap-4 sm:grid-cols-[2fr_1fr_1fr_1fr]"}>
        <label className="min-w-0 text-sm font-bold">
          {t.taskLabel}
          <span className="relative mt-1 block">
            <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              placeholder={t.titleOrId}
              className={field + " ps-9"}
              maxLength={150}
              value={filters.q}
              onChange={(e) => change("q")(e.target.value)}
            />
          </span>
        </label>
        <Select
          title={t.level}
          options={levels}
          value={filters.level}
          change={change("level")}
          allLabel={t.allLevels}
        />
        {(["from", "to"] as const).map((k) => (
          <label key={k} className="text-sm font-bold">
            {t[k]}
            <input
              type="date"
              className={field + " mt-1 font-normal"}
              value={filters[k]}
              onChange={(e) => change(k)(e.target.value)}
            />
          </label>
        ))}
        {invalid && (
          <p role="alert" className="text-sm text-danger sm:col-span-4">
            {t.filterError}
          </p>
        )}
      </div>
      <section className={panel + " grid gap-2"} aria-labelledby="task-list">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
          <div>
            <h2 id="task-list" className="text-xl font-bold">
              {t.tasksHeading}
            </h2>
            <p className="text-sm text-ink-muted">
              {t.tasksSummary
                .replace("{tasks}", formatNumber(locale, data?.items.length ?? 0))
                .replace("{answers}", formatNumber(locale, answers))}
            </p>
          </div>
          <Select
            required
            title={t.sort}
            options={Object.keys(SORTS)}
            value={filters.sort}
            change={(value) => change("sort")(value)}
            labels={{
              not_observed: t.mostNotYet,
              independent: t.mostOwn,
              reminder: t.mostReminder,
              total: t.mostAnswers,
            }}
          />
        </div>
        {placeholder}
        {data?.items.length === 0 && <Empty />}
        <ul className="divide-y divide-line">
          {data?.items.map((task) => (
            <TaskRow key={task.id} task={task} filters={asked} />
          ))}
        </ul>
      </section>
    </>
  );
}

const meta = (task: Task, t: ReturnType<typeof useI18n>["dict"]["reviewAdmin"]) =>
  [
    task.code,
    task.domain ? t[task.domain] : t.familyTask,
    task.level ? t[task.level as keyof typeof t] : t.allLevels,
  ]
    .filter(Boolean)
    .join(" · ");

function TaskRow({ task, filters }: { task: Task; filters: Filters }) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const top = topOf(task.outcomes, task.total);
  return (
    <li className="grid items-center gap-4 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto_auto]">
      <div className="min-w-0">
        <h3 className="font-bold [overflow-wrap:anywhere]">{task.title}</h3>
        <p className={sub}>{meta(task, t)}</p>
        {top === "not_observed" && (
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-1 text-xs font-bold text-amber-800 dark:text-amber-200">
            <TriangleAlertIcon className="size-3.5" />
            {t.needsLook}
          </p>
        )}
      </div>
      {task.total ? (
        <div className="grid gap-2">
          <div aria-hidden className="flex h-3 overflow-hidden rounded-full bg-background">
            {keys.map((key, i) => (
              <span
                key={key}
                style={{
                  width: (task.outcomes[key].percent ?? 0) + "%",
                  backgroundColor: colors[i],
                }}
              />
            ))}
          </div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {keys.map((key, i) => (
              <span
                key={key}
                className={
                  "flex items-center gap-1.5 " + (key === top ? "font-bold" : "text-ink-muted")
                }
              >
                <span className="size-2 rounded-full" style={{ backgroundColor: colors[i] }} />
                {t[key]} {percent(locale, task.outcomes[key].percent)}
              </span>
            ))}
          </p>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">{t.noAnswers}</p>
      )}
      <p className="text-end">
        <strong className="block text-lg">{formatNumber(locale, task.total)}</strong>
        <span className={sub}>{t.answers}</span>
      </p>
      <Link
        className={rowButton}
        to="."
        state={{ task: task.id, filters }}
        aria-label={t.viewOf.replace("{title}", task.title)}
      >
        {t.view}
      </Link>
    </li>
  );
}

const percent = (locale: "en" | "ar", value: number | null) =>
  ((value ?? 0) / 100).toLocaleString(locale, { style: "percent", maximumFractionDigits: 0 });

function TaskAnswers({ id, filters }: { id: string; filters: Filters }) {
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

/** The share of each answer: a donut with the total inside, or one column each. */
function Chart({
  kind,
  total,
  outcomes,
}: {
  kind: "donut" | "columns";
  total: number;
  outcomes: Outcomes;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const values = keys.map((key) => outcomes[key].percent ?? 0);
  const [first = 0, second = 0] = values;
  const legend = (
    <ul className="grid gap-3">
      {keys.map((key, i) => (
        <li key={key} className="flex items-start gap-2">
          <span
            className="mt-1.5 size-3 shrink-0 rounded-full"
            style={{ backgroundColor: colors[i] }}
          />
          <span>
            <span className="block font-bold">{t[key]}</span>
            <span className={sub}>
              {t.parentsShare
                .replace("{percent}", percent(locale, outcomes[key].percent))
                .replace("{count}", formatNumber(locale, outcomes[key].count))}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="flex flex-wrap items-center justify-around gap-8 py-4">
      {kind === "donut" ? (
        <div
          aria-hidden
          className="grid size-56 place-items-center rounded-full"
          style={{
            background: `conic-gradient(${colors[0]} 0 ${first}%, ${colors[1]} ${first}% ${first + second}%, ${colors[2]} ${first + second}% 100%)`,
          }}
        >
          <span className="grid size-36 place-items-center rounded-full bg-surface text-center">
            <span>
              <strong className="block text-3xl">{formatNumber(locale, total)}</strong>
              <span className="text-sm text-ink-muted">{t.answers}</span>
            </span>
          </span>
        </div>
      ) : (
        <div aria-hidden className="flex h-56 items-end gap-6 border-b border-line px-4">
          {keys.map((key, i) => (
            <div key={key} className="grid h-full w-14 content-end justify-items-center gap-1">
              <span className="text-sm font-bold">{percent(locale, outcomes[key].percent)}</span>
              <span
                className="w-full rounded-t-lg"
                style={{ height: Math.max(values[i] ?? 0, 2) + "%", backgroundColor: colors[i] }}
              />
            </div>
          ))}
        </div>
      )}
      {legend}
    </div>
  );
}

/** What the parents who gave this answer wrote, with their name and account id. */
function Notes({
  answers,
  status,
  timeZone,
}: {
  answers: Answer[];
  status: Key;
  timeZone: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  return (
    <section className={panel + " grid gap-3"} aria-labelledby="parent-notes">
      <div>
        <h2 id="parent-notes" className="text-xl font-bold">
          {t.notesHeading.replace("{answer}", t[status])}
        </h2>
        <p className="text-sm text-ink-muted">
          {t.notesCount.replace("{count}", formatNumber(locale, answers.length))}
        </p>
      </div>
      {answers.length === 0 ? (
        <p className="text-ink-muted">{t.noNotes}</p>
      ) : (
        <ul className="divide-y divide-line">
          {answers.map((answer) => (
            <li
              key={answer.id}
              className="grid gap-1 py-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:gap-6"
            >
              <div className="min-w-0">
                <bdi className="block font-bold">{answer.parent?.name ?? t.deletedAccount}</bdi>
                {answer.parent && (
                  <bdi className={sub + " [overflow-wrap:anywhere] tabular-nums select-all"}>
                    {answer.parent.id}
                  </bdi>
                )}
                <time className={sub} dateTime={answer.at}>
                  {formatDate(locale, new Date(answer.at), {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone,
                  })}
                </time>
              </div>
              <div className="min-w-0 [overflow-wrap:anywhere] whitespace-pre-wrap">
                {answer.note ? (
                  <p dir="auto">{answer.note}</p>
                ) : (
                  <p className="text-ink-muted">{t.noNote}</p>
                )}
                {answer.additionalNote && (
                  <p dir="auto" className="mt-1 text-sm text-ink-muted">
                    {answer.additionalNote}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
