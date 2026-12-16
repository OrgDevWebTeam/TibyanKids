import { useState } from "react";
import { Link, useLocation } from "react-router";
import { Dialog, AlertBanner } from "@tibyan/ui";
import { apiRequest } from "@/lib/api/client";

import { useReview } from "./review-layout";
import { useRecords, useFilters, Records, type Pager } from "./moderation-list";
import { panel, controls, Select, field, button, link, Empty } from "./controls";

type Report = {
  id: string;
  reference?: string;
  contentId?: string;
  contentTitle?: string;
  contentStatus?: string;
  subject?: string;
  createdAt: string;
  assigned?: string;
  unpublishedAt?: string;
  details?: string;
  description?: string;
  reason?: "incorrect" | "inappropriate" | "other" | "not_for_age";
  reporterRole: "parent" | "teacher" | "child" | "content_admin" | "reviewer" | "platform_admin";
  status: "open" | "fixed" | "dismissed" | "in_review";
};
type Page = Pager & { timeZone: string; items: Report[] };
type Action = "unpublish" | "forward" | "dismiss";
export function availableActions(item: Report): Action[] {
  if (item.status === "in_review") return ["dismiss"];
  if (item.status !== "open") return [];
  const actions: Action[] = ["forward", "dismiss"];
  if (item.contentId && item.contentStatus === "published" && !item.unpublishedAt)
    actions.unshift("unpublish");
  return actions;
}
export function Component() {
  const id = (useLocation().state as { id?: string } | null)?.id;
  return id ? <ReportDetail key={id} id={id} /> : <Reports />;
}
function Reports() {
  const f = useFilters(true);
  const { data, t, locale, placeholder } = useRecords<Page>("/reports?scope=content&" + f.query);

  const from = f.query.get("from") ?? "",
    to = f.query.get("to") ?? "";
  return (
    <>
      <h1 className="text-3xl font-bold">{t.reported}</h1>
      <div className={controls}>
        {f.search}
        <Select
          title={t.reporter}
          options={["parent", "child", "teacher"]}
          value={f.query.get("reporterRole") ?? ""}
          change={(v) => f.change("reporterRole", v)}
        />
        <Select
          title={t.state}
          options={["open", "in_review", "dismissed", "fixed"]}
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
        {f.order}
        <bdi>{data?.timeZone}</bdi>
      </div>
      {f.chips}
      {from && to && from > to ? (
        <AlertBanner tone="danger">{t.filterError}</AlertBanner>
      ) : (
        placeholder
      )}
      {data && (
        <Records active={f.active} empty={t.reportEmpty} data={data} change={f.change}>
          {data.items.map((r) => (
            <article key={r.id} className="flex flex-wrap items-center gap-4 py-5">
              <div className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]">
                <h2 className="font-bold">{r.contentTitle ?? r.subject ?? t.unavailable}</h2>
                <bdi className="text-sm text-ink-muted">{r.reference ?? r.id}</bdi>
              </div>
              <div className="text-sm">
                <p>{t[r.reporterRole]}</p>
                <time dateTime={r.createdAt} className="text-ink-muted">
                  {new Date(r.createdAt).toLocaleString(locale, { timeZone: data.timeZone })}
                </time>
              </div>
              <span className="rounded-full bg-secondary px-3 py-1 text-sm text-on-secondary">
                {t[r.status]}
              </span>
              <Link
                className={link}
                to={"/" + locale + "/review/reports"}
                state={{ id: r.id, filters: f.query.toString() }}
              >
                {t.itemDetails}
              </Link>
            </article>
          ))}
        </Records>
      )}
    </>
  );
}
function ReportDetail({ id }: { id: string }) {
  const { data, t, locale, token, reload, placeholder } = useRecords<Page>(
    "/reports?scope=content&reportId=" + encodeURIComponent(id),
  );
  const { refresh } = useReview();
  const [action, set] = useState<Action>(),
    [busy, setBusy] = useState(false),
    [failed, error] = useState(false),
    [message, success] = useState("");
  const { state } = useLocation();
  const row = data?.items[0];
  async function confirm(a: Action) {
    setBusy(true);
    error(false);
    success("");
    const r = await apiRequest("/api/v1/content/reports/" + id, {
      token,
      method: "PATCH",
      body: a === "dismiss" ? { status: "dismissed" } : { action: a },
    });
    setBusy(false);
    if (!r.ok) {
      error(true);
      return;
    }
    success(a === "dismiss" ? t.dismissed : a === "forward" ? t.in_review : t.unpublished);
    set(undefined);
    reload();
    refresh();
  }
  const back = (
    <Link
      className={link + " self-start"}
      to={"/" + locale + "/review/reports"}
      state={{ filters: state?.filters }}
    >
      {t.reported}
    </Link>
  );
  if (!row || !data)
    return (
      <>
        {back}
        {placeholder ?? <Empty />}
      </>
    );
  const title = row.contentTitle ?? row.subject ?? t.unavailable;
  return (
    <>
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold [overflow-wrap:anywhere]">{title}</h1>
        <strong className="rounded-full bg-secondary px-4 py-2 text-on-secondary">
          {t[row.status]}
        </strong>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <article className={panel + " min-w-0 space-y-4"}>
          <bdi className="text-sm text-ink-muted">{row.reference ?? row.id}</bdi>
          {row.reason && <h2 className="text-xl font-bold">{t[row.reason]}</h2>}
          <p dir="auto" className="[overflow-wrap:anywhere] whitespace-pre-wrap">
            {row.description ?? row.details}
          </p>
          {row.contentId && row.contentStatus && (
            <Link
              className={link}
              to={"/" + locale + "/review/queue/detail"}
              state={{ id: row.contentId, editor: true }}
            >
              {t.preview}
            </Link>
          )}
          {row.unpublishedAt && <p>{t.unpublished}</p>}
        </article>
        <dl className={panel + " grid gap-3"}>
          <dt className="text-sm text-ink-muted">{t.received}</dt>
          <dd>
            {new Date(row.createdAt).toLocaleString(locale, { timeZone: data.timeZone })}{" "}
            <bdi>{data.timeZone}</bdi>
          </dd>
          <dt className="text-sm text-ink-muted">{t.reporter}</dt>
          <dd>{t[row.reporterRole]}</dd>
          <dt className="text-sm text-ink-muted">{t.reviewer}</dt>
          <dd>{row.assigned ?? t.unassigned}</dd>
        </dl>
      </div>
      <div className={controls}>
        {availableActions(row).map((a) => (
          <button
            key={a}
            className={a === "forward" ? button : link}
            onClick={() => {
              error(false);
              set(a);
            }}
          >
            {t[a]}
          </button>
        ))}
      </div>
      {action && (
        <Dialog
          open
          title={t[action]}
          closeLabel={t.cancel}
          onClose={() => {
            if (!busy) set(undefined);
          }}
          actions={
            <>
              <button className={link} disabled={busy} onClick={() => set(undefined)}>
                {t.cancel}
              </button>
              <button className={button} disabled={busy} onClick={() => void confirm(action)}>
                {failed ? t.retry : t.confirm}
              </button>
            </>
          }
        >
          <strong>{title}</strong>
          <p className="my-3">{t[`${action}Hint`]}</p>
          {failed && <AlertBanner tone="danger">{t.conflict}</AlertBanner>}
        </Dialog>
      )}
    </>
  );
}
