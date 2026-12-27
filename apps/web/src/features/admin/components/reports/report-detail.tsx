import { useState } from "react";
import { Link, useLocation } from "react-router";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { changed, useFlagsData } from "@/features/admin/components/support-flags";
import { apiRequest } from "@/shared/api/client";
import {
  path,
  type State,
  type Detail,
  type Closed,
  panel,
  link,
  dot,
  crumb,
  useText,
  Reporter,
  Chip,
} from "./report-parts";
import { ReportText, ReportHistory, ReportActions, DismissDialog } from "./report-cards";

/** One report with its history and actions. */
export function Report({
  id,
  token,
  done,
}: {
  id: string;
  token: string;
  done: (result: Closed) => void;
}) {
  const { t, admin, reasons, name, type, time } = useText();
  const { pathname } = useLocation();
  const { data, reload } = useFlagsData<Detail>(path + "/" + id, token);
  const [busy, send] = useState(false);
  const [notice, notify] = useState<{ ok: boolean; text: string }>();
  const [owner, choose] = useState<string>();
  const [note, write] = useState("");
  const [dismissing, dismiss] = useState(false);
  const report = data?.report;
  const title = report && [report.reference, type(report)].filter(Boolean).join(dot);
  const header = (
    <>
      <PageTitle title={report?.reference ?? admin.pages.reported} />
      <nav aria-label={t.trail} className="text-sm text-ink-muted">
        <Link to={pathname} className={link}>
          {admin.pages.reported}
        </Link>
        {report && (
          <>
            {crumb}
            <bdi>{report.reference ?? report.subject}</bdi>
          </>
        )}
      </nav>
    </>
  );
  if (!report)
    return (
      <>
        {header}
        {data === null ? (
          <AlertBanner tone="danger">
            {t.error}
            <button className={"ms-3 " + link} onClick={reload}>
              {admin.audit.retry}
            </button>
          </AlertBanner>
        ) : (
          <Skeleton className="h-96" />
        )}
      </>
    );

  async function act(action: "assign" | "resolve" | "dismiss", body: object = {}) {
    if (busy || !report) return;
    send(true);
    notify(undefined);
    const result = await apiRequest<{ report: { status: State }; notified?: boolean }>(
      path + "/" + id + "/" + action,
      { token, method: "POST", body: { version: report.version, ...body } },
    );
    send(false);
    dismiss(false);
    if (!result.ok) {
      const { kind, code } = result.error;
      notify({
        ok: false,
        text:
          code === "stale"
            ? t.stale
            : kind === "conflict"
              ? t.ownerGone
              : kind === "invalid"
                ? admin.customers.invalid
                : t.failed,
      });
      reload();
      return;
    }
    if (action !== "assign") {
      done({
        reference: report.reference,
        status: result.data.report.status,
        notified: result.data.notified === true,
      });
      return;
    }
    choose(undefined);
    notify({ ok: true, text: t.assignedNow });
    changed();
    reload();
  }
  const open = report.status === "new" || report.status === "in_progress";
  const owned = report.assignedTo?.id ?? "";
  const selected = owner ?? owned;
  return (
    <>
      {header}
      <header className="space-y-2">
        <h1 className="text-3xl font-bold [overflow-wrap:anywhere]">
          <bdi>{title}</bdi>
        </h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <Chip status={report.status} />
          {time(report.createdAt)}
        </p>
      </header>
      {notice && <AlertBanner tone={notice.ok ? "success" : "danger"}>{notice.text}</AlertBanner>}
      <div className="grid items-start gap-5 text-sm lg:grid-cols-[minmax(0,2.3fr)_minmax(260px,1fr)]">
        <div className="min-w-0 space-y-5">
          <ReportText report={report} />
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.reporter}</h2>
            <Reporter report={report} />
            {report.reason && <p className="font-bold">{reasons[report.reason]}</p>}
            {(report.description || report.manageable) && (
              <p className="whitespace-pre-wrap" dir="auto">
                {report.description ?? t.removed}
              </p>
            )}
          </section>
          <ReportHistory report={report} />
        </div>
        {open && !report.manageable ? (
          <section className={panel}>
            <h2 className="text-lg font-bold">{admin.customers.reviewer}</h2>
            <p className="text-ink-muted">{t.readOnly}</p>
          </section>
        ) : open ? (
          <ReportActions
            act={act}
            selected={selected}
            choose={choose}
            report={report}
            data={data}
            owned={owned}
            busy={busy}
            dismiss={dismiss}
            note={note}
            write={write}
          />
        ) : (
          <section className={panel}>
            <h2 className="text-lg font-bold">{t[report.status]}</h2>
            <p className="text-ink-muted">
              {t.assigned}
              {dot}
              <bdi>{report.manageable ? name(report.assignedTo) : admin.customers.reviewer}</bdi>
            </p>
            {report.note && (
              <>
                <h3 className="font-bold">{admin.flags.resolution}</h3>
                <p className="whitespace-pre-wrap" dir="auto">
                  {report.note}
                </p>
              </>
            )}
          </section>
        )}
      </div>
      {dismissing && <DismissDialog dismiss={dismiss} busy={busy} act={act} />}
    </>
  );
}
