import { buttonClasses } from "@tibyan/ui";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import { type ContentRow, TABS, type Tab, dayMonth } from "@/features/content/utils/content-list";
import { fixOf, openOf } from "@/features/content/utils/content-target";
import {
  ChevronForwardIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useMediaQuery } from "@/shared/hooks/use-media-query";
import { useRowText } from "@/features/content/hooks/use-row-text";
import { CARD, LINK, type State, CELL, CodeLine, TypeChip, RowTitle } from "./list-basics";

/** In review's four tabs, each with its count: All · 8, In review · 3, Approved · 3, Rejected · 2. */
export function ReviewTabs({
  tab,
  counts,
  onTab,
}: {
  tab: Tab;
  counts: Record<Tab, number> | undefined;
  onTab: (tab: Tab) => void;
}) {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.inReview;
  return (
    <div role="group" aria-label={r.tabsLabel} className="flex flex-wrap gap-2">
      {TABS.map((name) => {
        const on = name === tab;
        const count = counts ? formatNumber(locale, counts[name]) : "–";
        return (
          <button
            key={name}
            type="button"
            aria-pressed={on}
            onClick={() => onTab(name)}
            className={`min-h-[54px] rounded-full border-2 px-[18px] text-[15px] leading-5 font-bold whitespace-nowrap ${FOCUS_RING} ${
              on
                ? "border-primary bg-secondary text-on-secondary"
                : "border-control bg-surface text-ink hover:border-control-hover"
            }`}
          >
            {r.tab.replace("{name}", r.tabs[name]).replace("{count}", count)}
          </button>
        );
      })}
    </div>
  );
}

/** The tabs' counts, kept while the next page loads so they do not blink. */
export function useCounts(state: State) {
  const [counts, setCounts] = useState<Record<Tab, number> | undefined>();
  const fresh = state.status === "ready" ? state.list.counts : undefined;
  useEffect(() => {
    if (fresh) setCounts(fresh);
  }, [fresh]);
  return fresh ?? counts;
}

/** In review's status: In review (blue, clock), Approved (green, tick) or Rejected (red, cross). */
function ReviewPill({ status }: { status: string }) {
  const { dict } = useI18n();
  const tabs = dict.contentAdmin.inReview.tabs;
  const [Icon, tone, name] =
    status === "rejected"
      ? [CircleXIcon, "bg-danger-tint text-danger", tabs.rejected]
      : status === "in_review"
        ? [ClockIcon, "bg-info-tint text-info", tabs.in_review]
        : [CircleCheckIcon, "bg-success-tint text-success", tabs.approved];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[13px] leading-5 font-medium whitespace-nowrap ${tone}`}
    >
      <Icon className="size-4 shrink-0" />
      {name}
    </span>
  );
}

/** Approvals' Open: an arrow on computers, as it opens the item and has no menu; the word on phones. */
function OpenLink({ row, arrow = false }: { row: ContentRow; arrow?: boolean }): ReactNode {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.inReview;
  const target = openOf(row);
  const label = r.openLabel.replace("{title}", row.title);
  const look = arrow
    ? `grid size-11 place-items-center rounded-full text-ink-muted hover:bg-background ${FOCUS_RING}`
    : `${LINK} leading-6`;
  const inside = arrow ? <ChevronForwardIcon className="size-5" /> : r.open;
  if (target) {
    return (
      <Link
        to={`/${locale}/admin/${target.page}`}
        state={{ id: target.id }}
        aria-label={label}
        className={look}
      >
        {inside}
      </Link>
    );
  }
  return (
    <button type="button" aria-disabled="true" aria-label={label} className={look}>
      {inside}
    </button>
  );
}

/** The note across the columns that show: a wider cell would add empty columns to the table. */
export function NoteCell({ row }: { row: ContentRow }) {
  const level = useMediaQuery("(min-width: 80rem)");
  const edited = useMediaQuery("(min-width: 64rem)");
  return (
    <td colSpan={5 + Number(level) + Number(edited)} className="px-4 pb-4">
      <RejectionBox row={row} resend={false} />
    </td>
  );
}

/** "Rejected by Sh. Yusuf · 10 Dec", the reviewer's notes, and (`resend`) Edit and resend. */
export function RejectionBox({
  row,
  phone = false,
  resend: withResend = true,
}: {
  row: ContentRow;
  phone?: boolean;
  resend?: boolean;
}) {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.inReview;
  const rejection = row.rejection;
  if (!rejection) return null;
  // Isolated, so a name in the other language does not reorder the date
  const date = `\u2068${dayMonth(locale, new Date(rejection.at))}\u2069`;
  const who = rejection.by
    ? r.rejectedBy.replace("{name}", `\u2068${rejection.by.name}\u2069`).replace("{date}", date)
    : r.rejectedOn.replace("{date}", date);
  const target = fixOf(row);
  const label = r.editResendLabel.replace("{title}", row.title);
  const look = phone
    ? `${LINK} self-start text-sm leading-5`
    : `${buttonClasses("secondary")} shrink-0`;
  const resend = !withResend ? null : target ? (
    <Link
      to={`/${locale}/admin/${target.page}`}
      state={{ id: target.id }}
      aria-label={label}
      className={look}
    >
      {r.editResend}
    </Link>
  ) : (
    <button type="button" aria-disabled="true" aria-label={label} className={look}>
      {r.editResend}
    </button>
  );
  const notes = (
    <>
      <p className="text-sm leading-5 font-bold text-danger">
        <bdi>{who}</bdi>
      </p>
      {rejection.notes.map((note, index) => (
        <p key={index} className="text-sm leading-5 font-medium text-ink">
          <bdi>{note}</bdi>
        </p>
      ))}
    </>
  );
  if (phone) {
    return (
      <div className="flex gap-3 rounded-card border-2 border-s-4 border-danger-fill bg-danger-tint p-4">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-danger-fill text-on-fill">
          <CircleXIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          {notes}
          {resend}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-danger-tint p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">{notes}</div>
      {resend}
    </div>
  );
}

/** What was sent as a row: title and code, type, when it was sent, its status and the arrow that opens it. */
export function ReviewRow({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  const rejected = row.status === "rejected" && row.rejection;
  return (
    <>
      <tr className="h-[70px] border-t border-line first:border-t-0">
        <td className="px-4 py-3">
          <RowTitle title={row.title} />
          <CodeLine
            row={row}
            className="block truncate text-[13px] leading-5 font-medium text-ink-muted"
          />
        </td>
        <td className="px-4">
          <TypeChip name={text.kind} />
        </td>
        <td className={CELL}>{text.submitted}</td>
        <td className="px-4">
          <ReviewPill status={row.status} />
        </td>
        <td className="px-2 text-end">
          <OpenLink row={row} arrow />
        </td>
      </tr>
      {rejected && (
        <tr>
          <td colSpan={5} className="px-4 pb-4">
            <RejectionBox row={row} />
          </td>
        </tr>
      )}
    </>
  );
}

/** What was sent as a card on phones (574-219142), with the rejection under its card. */
export function ReviewCard({ row }: { row: ContentRow }) {
  const text = useRowText(row);
  return (
    <li className="flex flex-col gap-3">
      <div className={`${CARD} flex flex-col gap-2 p-4`}>
        <span className="leading-6 font-bold text-ink">
          <bdi>{row.title}</bdi>
        </span>
        <CodeLine row={row} className="text-sm leading-5 font-medium text-ink-muted" />
        <span className="text-sm leading-5 font-medium text-ink-muted">
          {[text.kind, text.submitted].join(" · ")}
        </span>
        <span className="mt-1 flex items-center justify-between gap-4">
          <ReviewPill status={row.status} />
          <OpenLink row={row} />
        </span>
      </div>
      {row.status === "rejected" && <RejectionBox row={row} phone />}
    </li>
  );
}
