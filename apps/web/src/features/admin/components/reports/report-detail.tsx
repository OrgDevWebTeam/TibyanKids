import { useState } from "react";
import { Link, useLocation } from "react-router";
import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { field } from "@/features/admin/components/customer-actions";
import { changed, useFlagsData } from "@/features/admin/components/support-flags";
import {
  CheckIcon,
  CloseIcon,
  LockIcon,
  TriangleAlertIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar } from "@/shared/components/frame-look";
import { apiRequest } from "@/shared/api/client";
import {
  path,
  NOTE_MAX,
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

export function Report({
  id,
  token,
  done,
}: {
  id: string;
  token: string;
  done: (result: Closed) => void;
}) {
  const { t, admin, reasons, n, name, type, time } = useText();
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
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.what}</h2>
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid h-20 w-28 place-items-center rounded-control bg-surface-muted text-primary">
                <TriangleAlertIcon className="size-7" />
              </span>
              <div className="min-w-0 flex-1 basis-48">
                <strong className="block text-base">
                  <bdi>{report.subject ?? t.removed}</bdi>
                </strong>
                <span className="text-ink-muted">
                  <bdi>{type(report)}</bdi>
                </span>
              </div>
            </div>
          </section>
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
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.activity}</h2>
            <ul className="space-y-4">
              {report.activity.map((item, i) => (
                <li key={i} className="flex items-center gap-3">
                  <Avatar name={item.by ?? t.system} size="top" letters={2} />
                  <div>
                    <strong className="block">
                      {t.events[item.kind]} {item.to && <bdi>{item.to}</bdi>}
                    </strong>
                    <span className="text-ink-muted">
                      {item.by && (
                        <>
                          <bdi>{item.by}</bdi>
                          {dot}
                        </>
                      )}
                      {time(item.at)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
        {open && !report.manageable ? (
          <section className={panel}>
            <h2 className="text-lg font-bold">{admin.customers.reviewer}</h2>
            <p className="text-ink-muted">{t.readOnly}</p>
          </section>
        ) : open ? (
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.actions}</h2>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void act("assign", { owner: selected });
              }}
            >
              <label className="font-bold">
                {t.assignTo}
                <select
                  className={field}
                  value={selected}
                  onChange={(e) => choose(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    {admin.flags.unassigned}
                  </option>
                  {report.assignedTo && !data.owners.some((o) => o.id === owned) && (
                    <option value={owned} disabled>
                      {name(report.assignedTo) + " " + admin.customers.unavailable}
                    </option>
                  )}
                  {data.owners.map((person) => (
                    <option key={person.id} value={person.id}>
                      {name(person)}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="submit"
                variant="secondary"
                disabled={busy || !selected || selected === owned}
              >
                <UserIcon className="size-5" />
                {t.assign}
              </Button>
            </form>
            <Button variant="ghost" fullWidth disabled={busy} onClick={() => dismiss(true)}>
              <CloseIcon className="size-4" />
              {t.dismiss}
            </Button>
            <form
              className="grid gap-3 border-t border-line pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                void act("resolve", { note: note.trim() });
              }}
            >
              <label className="font-bold">
                {admin.flags.resolution}
                <textarea
                  className={field}
                  rows={2}
                  maxLength={NOTE_MAX}
                  value={note}
                  aria-describedby="note-help"
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <Button type="submit" disabled={busy || !note.trim()}>
                <CheckIcon className="size-5" />
                {t.resolve}
              </Button>
              <p id="note-help" className="flex items-center gap-1 text-xs text-ink-muted">
                <LockIcon className="size-4 shrink-0" />
                {note.trim() ? t.private + " " + n(note.length) + " / " + n(NOTE_MAX) : t.needNote}
              </p>
            </form>
          </section>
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
      {dismissing && (
        <Dialog
          open
          title={t.dismissAsk}
          closeLabel={admin.customers.cancel}
          onClose={() => dismiss(false)}
          actions={
            <>
              <Button variant="ghost" onClick={() => dismiss(false)}>
                {admin.customers.cancel}
              </Button>
              <Button disabled={busy} onClick={() => void act("dismiss")}>
                {t.dismiss}
              </Button>
            </>
          }
        >
          {t.dismissHelp}
        </Dialog>
      )}
    </>
  );
}
