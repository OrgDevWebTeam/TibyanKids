import { Link } from "react-router";
import { formatDate } from "@/shared/i18n/format";
import { levelsOf } from "@/features/content/utils/content-list";
import {
  type Domain,
  type Kind,
  panel,
  Select,
  chip,
  rowButton,
  sub,
} from "@/features/review/components/controls";
import {
  separator,
  pageSize,
  useRecords,
  useFilters,
  Records,
  type Pager,
} from "@/features/review/components/moderation-list";
type Row = {
  id: string;
  code: string | null;
  domain: Domain | null;
  level: string | null;
  levels?: string[];
  title: string;
  type: Kind;
  ageBand: string;
  submitter: string | null;
  submittedAt: string | null;
  unavailable: boolean;
};
/** The content that waits for a review. */
export function Component() {
  const f = useFilters();
  const { data, t, locale, placeholder } = useRecords<Pager & { ageBands: string[]; items: Row[] }>(
    "?queue=true&limit=" + pageSize + "&" + f.query,
  );
  return (
    <div className="grid min-w-0 gap-5">
      <header className="grid grid-cols-[2fr_1fr] items-end gap-3">
        <div>
          <h1 className="text-3xl font-bold">{t.review}</h1>
          <p className="text-sm text-ink-muted">
            {t.awaiting}
            {separator}
            {data?.total ?? "—"}
          </p>
        </div>
        {f.order}
      </header>
      <div className={panel + " grid gap-4"}>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          {f.search}
          <Select
            title={t.age}
            options={data?.ageBands ?? ["6-8", "9-11", "12-14"]}
            value={f.query.get("ageBand") ?? ""}
            change={(v) => f.change("ageBand", v)}
          />
        </div>
        {f.chips}
      </div>
      {data?.items.some((r) => r.unavailable) && (
        <p className="rounded-control border border-orange-400 p-3">{t.away}</p>
      )}
      {placeholder}
      {data && (
        <Records
          headers={[t.contentLabel, t.type, t.domain, t.submitted, t.waitingSince, ""]}
          clear={f.clear}
          hint={t.reviewHint}
          data={data}
          active={f.active}
          change={f.change}
          empty={t.queueEmpty}
        >
          {data.items.map((row) => {
            const minutes = row.submittedAt
              ? Math.max(0, Math.floor((Date.now() - Date.parse(row.submittedAt)) / 60000))
              : null;
            const days = minutes === null ? null : Math.floor(minutes / 1440);
            return (
              <tr key={row.id} className={row.unavailable ? "bg-secondary/50" : ""}>
                <td className="max-w-64 [overflow-wrap:anywhere]">
                  <h2 className="font-bold">{row.title}</h2>
                  <bdi className={sub}>{row.code ?? row.id}</bdi>
                </td>
                <td>
                  <span className={chip}>{t[row.type]}</span>
                </td>
                <td>
                  {row.domain ? t[row.domain] : t.familyTask}
                  <span className={sub}>
                    {levelsOf(row)
                      .map((level) => t[level])
                      .join(", ") || t.allLevels}
                  </span>
                </td>
                <td>
                  {row.submitter ?? t.unavailable}
                  <span className={sub}>{t.contentAdmin}</span>
                  {row.unavailable && <strong className="block text-danger">{t.away}</strong>}
                </td>
                <td className="whitespace-nowrap">
                  {row.submittedAt ? (
                    <>
                      <time dateTime={row.submittedAt}>
                        {formatDate(locale, new Date(row.submittedAt), {
                          day: "numeric",
                          month: "short",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </time>
                      <span className={sub}>
                        {!days
                          ? t.dayToday
                          : t.waitingFor.replace(
                              "{time}",
                              new Intl.NumberFormat(locale, {
                                style: "unit",
                                unit: "day",
                                unitDisplay: "long",
                              }).format(days),
                            )}
                      </span>
                    </>
                  ) : (
                    t.unavailable
                  )}
                </td>
                <td>
                  <Link
                    className={rowButton}
                    to="detail"
                    state={{ id: row.id, filters: f.query.toString() }}
                    aria-label={t.reviewOf.replace("{title}", row.title)}
                  >
                    {t.reviewAction}
                  </Link>
                </td>
              </tr>
            );
          })}
        </Records>
      )}
    </div>
  );
}
