import { Link, useLocation } from "react-router";
import { AlertBanner } from "@tibyan/ui";
import {
  separator,
  pageSize,
  useRecords,
  useFilters,
  Records,
} from "@/features/review/components/moderation-list";
import { panel, Select, field, rowButton, sub } from "@/features/review/components/controls";
import { type Page, ReportDetail } from "@/features/review/components/report-detail";
import { Badge, Reporter } from "@/features/review/components/report-parts";

/** One report, or the list of them. */
export function Component() {
  const id = (useLocation().state as { id?: string } | null)?.id;
  return id ? <ReportDetail key={id} id={id} /> : <Reports />;
}

/** The reports about content. */
function Reports() {
  const f = useFilters(true);
  const { data, t, locale, placeholder } = useRecords<Page>(
    "/reports?scope=content&limit=" + pageSize + "&" + f.query,
  );

  const from = f.query.get("from") ?? "",
    to = f.query.get("to") ?? "";
  return (
    <>
      <header className="grid grid-cols-[2fr_1fr] items-end gap-3">
        <div>
          <h1 className="text-3xl font-bold">{t.reported}</h1>
          <p className="text-sm text-ink-muted">
            {t.reportsIntro}
            {separator}
            {data?.total ?? "—"}
          </p>
        </div>
        {f.order}
      </header>
      <div className={panel + " grid gap-4"}>
        <div className="flex flex-wrap gap-4">
          {f.search}
          <fieldset className="text-sm">
            <legend>{t.reporter}</legend>
            <div className="flex flex-wrap gap-1">
              {(["", "parent", "child", "teacher"] as const).map((role) => (
                <button
                  key={role}
                  aria-pressed={(f.query.get("reporterRole") ?? "") === role}
                  onClick={() => f.change("reporterRole", role)}
                  className="rounded-full border border-line px-3 py-2 aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-primary"
                >
                  {role ? t[role] : t.all}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          {" "}
          <Select
            title={t.state}
            options={["open", "in_review", "dismissed", "fixed"]}
            labels={{ in_review: t.noteSent }}
            value={f.query.get("status") ?? ""}
            change={(v) => f.change("status", v)}
          />
          {(["from", "to"] as const).map((k) => (
            <label key={k} className="text-sm">
              {t[k]}
              <input
                className={field}
                type="date"
                value={f.query.get(k) ?? ""}
                onChange={(e) => f.change(k, e.target.value)}
              />
            </label>
          ))}
        </div>
        {f.chips}
      </div>
      {from && to && from > to ? (
        <AlertBanner tone="danger">{t.filterError}</AlertBanner>
      ) : (
        placeholder
      )}
      {data && (
        <Records
          headers={[t.reporter, t.contentLabel, t.dateLabel, t.state, ""]}
          clear={f.clear}
          hint={t.reportsIntro}
          active={f.active}
          empty={t.reportEmpty}
          data={data}
          change={f.change}
        >
          {data.items.map((r) => (
            <tr key={r.id}>
              <td>
                <Reporter row={r} />
              </td>
              <td className="max-w-72 [overflow-wrap:anywhere]">
                <span className="font-bold">{r.contentTitle ?? r.subject ?? t.unavailable}</span>
                {r.reference && <bdi className={sub}>{r.reference}</bdi>}
              </td>
              <td>
                <time dateTime={r.createdAt}>
                  {new Date(r.createdAt).toLocaleDateString(locale, {
                    timeZone: data.timeZone,
                    day: "numeric",
                    month: "short",
                  })}
                </time>
              </td>
              <td>
                <Badge status={r.status} />
              </td>
              <td>
                <Link
                  className={rowButton}
                  to={"/" + locale + "/review/reports"}
                  state={{ id: r.id, filters: f.query.toString() }}
                  aria-label={t.openReportOf.replace(
                    "{title}",
                    r.reference ?? r.contentTitle ?? r.subject ?? "",
                  )}
                >
                  {t.openReport}
                </Link>
              </td>
            </tr>
          ))}
        </Records>
      )}
    </>
  );
}
