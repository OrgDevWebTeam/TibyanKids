import { useState } from "react";
import { useLocation } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";
import { formatNumber } from "@/shared/i18n/format";
import { SearchIcon } from "@/shared/components/dashboard-icons";
import { useList, Select, Empty, field, panel, levels } from "./controls";
import { type Data, SORTS, type Filters } from "./statistics-types";
import { TaskRow } from "./statistics-row";
import { TaskAnswers } from "./statistics-task";

// Task statistics: how parents answered "How did it go?" after each task (on their own, after a
// reminder, not yet), as each task's share of parents. View opens one task: the donut or the columns,
// and under each answer the parents' notes with their name and account id.

const initial: Filters = { q: "", level: "", from: "", to: "", sort: "not_observed" };

/** The filters as the end of an address. */
const query = (filters: Filters) =>
  new URLSearchParams(
    Object.entries({ ...filters, order: "desc" }).filter(([, value]) => value),
  ).toString();

/** The list of the tasks, or one task's answers. */
export function Statistics() {
  const state = useLocation().state as { task?: string; filters?: Filters } | null;
  return state?.task ? (
    <TaskAnswers key={state.task} id={state.task} filters={state.filters ?? initial} />
  ) : (
    <TaskList start={state?.filters ?? initial} />
  );
}

/** The tasks with their answers. */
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
