import { Link } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";
import { formatNumber } from "@/shared/i18n/format";
import { TriangleAlertIcon } from "@/shared/components/dashboard-icons";
import { rowButton, sub } from "./controls";
import { keys, type Task, type Filters, topOf } from "./statistics-types";
import { colors, percent } from "./statistics-chart";

/** The task's code, planet and age in one line. */
export const meta = (task: Task, t: ReturnType<typeof useI18n>["dict"]["reviewAdmin"]) =>
  [
    task.code,
    task.domain ? t[task.domain] : t.familyTask,
    task.level ? t[task.level as keyof typeof t] : t.allLevels,
  ]
    .filter(Boolean)
    .join(" · ");

/** The answers of one task in short. */
export function TaskRow({ task, filters }: { task: Task; filters: Filters }) {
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
