import { Link } from "react-router";
import { type Kind, panel, Select, link } from "./controls";
import {
  separator,
  pageSize,
  useRecords,
  useFilters,
  Records,
  type Pager,
} from "./moderation-list";
type Row = {
  id: string;
  title: string;
  type: Kind;
  ageBand: string;
  submitter: string | null;
  submittedAt: string | null;
  unavailable: boolean;
};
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
          headers={[t.item, t.type, t.submitted, t.waiting, t.reviewAction]}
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
            return (
              <tr key={row.id} className={row.unavailable ? "bg-secondary/50" : ""}>
                <td className="max-w-64 [overflow-wrap:anywhere]">
                  <h2 className="font-bold">{row.title}</h2>
                  <bdi className="text-xs text-ink-muted">{row.id}</bdi>
                </td>
                <td>{t[row.type]}</td>
                <td>
                  {row.submitter ?? t.unavailable}
                  {row.unavailable && <strong className="block text-danger">{t.away}</strong>}
                </td>
                <td>
                  {minutes === null
                    ? t.unavailable
                    : minutes < 1440
                      ? t.dayToday
                      : new Intl.NumberFormat(locale, { style: "unit", unit: "day" }).format(
                          Math.floor(minutes / 1440),
                        )}
                </td>
                <td>
                  <Link
                    className={link}
                    to="detail"
                    state={{ id: row.id, filters: f.query.toString() }}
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
