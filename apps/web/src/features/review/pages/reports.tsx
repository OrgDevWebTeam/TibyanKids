import { useState } from "react";
import { Link, useLocation } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";
import { Dialog, AlertBanner } from "@tibyan/ui";
import { apiRequest } from "@/shared/api/client";

import { useReview } from "./review-layout";
import {
  separator,
  pageSize,
  useRecords,
  useFilters,
  Records,
  type Pager,
} from "@/features/review/components/moderation-list";
import {
  panel,
  Select,
  field,
  button,
  link,
  Empty,
  rowButton,
  sub,
} from "@/features/review/components/controls";
import {
  CircleXIcon,
  CloseIcon,
  UserIcon,
  ZapIcon,
  GraduationCapIcon,
  CircleCheckIcon,
  MessageCircleIcon,
} from "@/shared/components/dashboard-icons";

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
  /** The account that reported: a child reports with their parent's. Null once it is deleted. */
  reporter?: { id: string; name: string | null } | null;
  status: "open" | "fixed" | "dismissed" | "in_review";
  /** The reviewer's last note to the content's author: the report is then "in_review". */
  authorNote?: string | null;
};
type Page = Pager & { timeZone: string; items: Report[] };
/**
 * What the reviewer can do with an open report (Mohammad, 2026-12-26): resolve it, dismiss it, or
 * send a note to the content's author; and unpublish the content. A note keeps it open.
 */
type Action = "unpublish" | "resolve" | "note" | "dismiss";
const NOTE_MAX = 500;
export function availableActions(item: Report): Action[] {
  if (item.status !== "open" && item.status !== "in_review") return [];
  const actions: Action[] = ["resolve", "note", "dismiss"];
  if (item.contentId && item.contentStatus === "published" && !item.unpublishedAt)
    actions.unshift("unpublish");
  return actions;
}
export function Component() {
  const id = (useLocation().state as { id?: string } | null)?.id;
  return id ? <ReportDetail key={id} id={id} /> : <Reports />;
}
function Badge({ status }: { status: Report["status"] }) {
  const {
    dict: { reviewAdmin: t },
  } = useI18n();
  const color = {
    open: "bg-orange-500/15 text-orange-800 dark:text-orange-200",
    in_review: "bg-blue-500/15 text-blue-800 dark:text-blue-200",
    dismissed: "bg-secondary",
    fixed: "bg-emerald-500/15",
  };
  return (
    <span
      className={"rounded-control px-2 py-1 text-xs font-bold whitespace-nowrap " + color[status]}
    >
      {status === "open" ? t.newReport : status === "in_review" ? t.noteSent : t[status]}
    </span>
  );
}
/** Who reported: the role, the account's name and id. A child's report is on their parent's account. */
function Reporter({ row, full = false }: { row: Report; full?: boolean }) {
  const t = useI18n().dict.reviewAdmin;
  const Icon =
    row.reporterRole === "child"
      ? ZapIcon
      : row.reporterRole === "teacher"
        ? GraduationCapIcon
        : UserIcon;
  const child = row.reporterRole === "child";
  const name = row.reporter ? (row.reporter.name ?? t.unavailable) : t.deletedAccount;
  return (
    <div className="flex items-start gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
      <div className="min-w-0">
        <span className="block font-bold">{t[row.reporterRole]}</span>
        <span className={sub + (full ? " text-sm" : "")}>
          <bdi>{child ? t.childOf.replace("{name}", name) : name}</bdi>
        </span>
        {row.reporter && (
          <bdi className={sub + " [overflow-wrap:anywhere] tabular-nums select-all"}>
            {row.reporter.id}
          </bdi>
        )}
      </div>
    </div>
  );
}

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
function ReportDetail({ id }: { id: string }) {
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
        <article className={panel + " min-w-0 space-y-4 [overflow-wrap:anywhere]"}>
          <h2 className="text-xl font-bold">{t.reportLabel}</h2>
          <div>
            <p className="text-sm text-ink-muted">{t.contentTitle}</p>
            <strong>{title}</strong>
          </div>
          <div className="border-y border-line py-4">
            <p className="text-sm text-ink-muted">{t.description}</p>
            {row.reason && <strong>{t[row.reason]}</strong>}
            <p dir="auto" className="[overflow-wrap:anywhere] whitespace-pre-wrap">
              {row.description ?? row.details}
            </p>
          </div>
          <div className="border-b border-line pb-4">
            <p className="text-sm text-ink-muted">{t.reporter}</p>
            <Reporter row={row} full />
          </div>
          <div>
            <p className="text-sm text-ink-muted">{t.reporterId}</p>
            <bdi className="font-bold [overflow-wrap:anywhere] tabular-nums select-all">
              {row.reporter?.id ?? t.deletedAccount}
            </bdi>
          </div>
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
        <aside className={panel + " grid gap-4"}>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">{t.actions}</h2>
            <Badge status={row.status} />
          </div>
          <p className="text-sm text-ink-muted">
            {t.reviewer}
            {separator}
            {row.assigned ?? t.unassigned}
          </p>
          {message && (
            <p role="status" className="sr-only">
              {message}
            </p>
          )}
          {row.status !== "open" && (
            <div className="rounded-control border border-emerald-500 p-4 text-sm">
              <strong>
                {row.status === "dismissed"
                  ? t.dismissed
                  : row.status === "fixed"
                    ? t.fixed
                    : t.noteSent}
              </strong>
              <p>
                {row.status === "dismissed"
                  ? t.dismissInfo
                  : row.status === "fixed"
                    ? t.fixedInfo
                    : t.noteInfo}
              </p>
              {row.status === "in_review" && row.authorNote && (
                <p dir="auto" className="mt-2 [overflow-wrap:anywhere] whitespace-pre-wrap italic">
                  {row.authorNote}
                </p>
              )}
            </div>
          )}
          {availableActions(row).map((a) => {
            const Icon =
              a === "unpublish"
                ? CircleXIcon
                : a === "resolve"
                  ? CircleCheckIcon
                  : a === "note"
                    ? MessageCircleIcon
                    : CloseIcon;
            return (
              <button
                key={a}
                className={
                  "flex min-h-12 items-center justify-center gap-2 rounded-control font-bold " +
                  (a === "dismiss"
                    ? "text-ink-muted hover:bg-surface-muted"
                    : "border border-line bg-secondary text-primary hover:bg-primary hover:text-white")
                }
                onClick={() => {
                  error(false);
                  set(a);
                }}
              >
                <Icon className="size-5" />
                {t[a]}
              </button>
            );
          })}
        </aside>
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
