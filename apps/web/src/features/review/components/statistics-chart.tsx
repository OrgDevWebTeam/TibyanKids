import { useI18n } from "@/shared/i18n/locale-data";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import { BellIcon, ClockIcon, SparklesIcon } from "@/shared/components/dashboard-icons";
import { panel, sub } from "./controls";
import { keys, type Key, type Outcomes, type Answer } from "./statistics-types";

/** On their own, after a reminder, not yet: the design's green, amber and purple. */
export const colors = ["#34d399", "#fbbf24", "#8b7cf6"];
export const ICONS = { independent: SparklesIcon, reminder: BellIcon, not_observed: ClockIcon };

/** A number as a percentage. */
export const percent = (locale: "en" | "ar", value: number | null) =>
  ((value ?? 0) / 100).toLocaleString(locale, { style: "percent", maximumFractionDigits: 0 });

/** The share of each answer: a donut with the total inside, or one column each. */
export function Chart({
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
export function Notes({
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
