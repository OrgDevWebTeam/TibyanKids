import { useState } from "react";
import { Link, useLocation } from "react-router";
import { Dialog, AlertBanner } from "@tibyan/ui";
import { apiRequest } from "@/shared/api/client";
import { useReview } from "@/features/review/pages/review-layout";
import { useRecords, type Pager } from "@/features/review/components/moderation-list";
import { field, button, link, Empty } from "@/features/review/components/controls";
import { ReportedContent, ReportSide, type Report, type Action } from "./report-parts";

export type Page = Pager & { timeZone: string; items: Report[] };

const NOTE_MAX = 500;

/** One report about content. */
export function ReportDetail({ id }: { id: string }) {
  const { data, t, locale, token, reload, placeholder } = useRecords<Page>(
    "/reports?scope=content&reportId=" + encodeURIComponent(id),
  );
  const { refresh } = useReview();
  const [action, set] = useState<Action>(),
    [busy, setBusy] = useState(false),
    [failed, error] = useState(false),
    [message, success] = useState(""),
    [note, setNote] = useState("");
  const { state } = useLocation();
  const row = data?.items[0];
  async function confirm(a: Action) {
    setBusy(true);
    error(false);
    success("");
    const r = await apiRequest("/api/v1/content/reports/" + id, {
      token,
      method: "PATCH",
      body:
        a === "dismiss"
          ? { status: "dismissed" }
          : a === "resolve"
            ? { status: "fixed" }
            : a === "note"
              ? { action: "note", note: note.trim() }
              : { action: a },
    });
    setBusy(false);
    if (!r.ok) {
      error(true);
      return;
    }
    success(
      a === "dismiss"
        ? t.dismissed
        : a === "resolve"
          ? t.fixed
          : a === "note"
            ? t.noteSent
            : t.unpublished,
    );
    set(undefined);
    setNote("");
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
      <header>
        <div className="text-sm">
          {back}
          {locale === "ar" ? " ‹ " : " › "}
          <bdi>{row.reference ?? row.id}</bdi>
        </div>
        <h1 className="my-2 text-3xl font-bold [overflow-wrap:anywhere]">
          {t.reportLabel} <bdi>{row.reference ?? row.id}</bdi>
        </h1>
        <p className="text-sm text-ink-muted">
          {t.received} {new Date(row.createdAt).toLocaleString(locale, { timeZone: data.timeZone })}{" "}
          <bdi>{data.timeZone}</bdi>
        </p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <ReportedContent t={t} title={title} row={row} locale={locale} />
        <ReportSide t={t} row={row} message={message} error={error} set={set} />
      </div>
      {action && (
        <Dialog
          open
          title={t[action] + " “" + title + "”" + (locale === "ar" ? "؟" : "?")}
          closeLabel={t.cancel}
          onClose={() => {
            if (!busy) set(undefined);
          }}
          actions={
            <>
              <button className={link} disabled={busy} onClick={() => set(undefined)}>
                {t.cancel}
              </button>
              <button
                className={button}
                disabled={busy || (action === "note" && !note.trim())}
                onClick={() => void confirm(action)}
              >
                {failed ? t.retry : t[action]}
              </button>
            </>
          }
        >
          <p className="my-3">{t[`${action}Hint`]}</p>
          {action === "note" && (
            <label className="block text-sm font-bold">
              {t.noteLabel}
              <textarea
                dir="auto"
                rows={4}
                maxLength={NOTE_MAX}
                className={field + " mt-1 min-h-28 py-2"}
                value={note}
                disabled={busy}
                onChange={(e) => setNote(e.target.value)}
              />
              <span className="mt-1 block text-end text-xs font-normal text-ink-muted tabular-nums">
                {[note.length, NOTE_MAX].join("/")}
              </span>
            </label>
          )}
          {failed && <AlertBanner tone="danger">{t.conflict}</AlertBanner>}
        </Dialog>
      )}
    </>
  );
}
