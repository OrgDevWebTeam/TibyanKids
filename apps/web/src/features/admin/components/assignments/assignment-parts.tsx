import { AlertBanner, Button, SelectField } from "@tibyan/ui";
import { useState } from "react";
import { type TeacherAssignment, endAssignment } from "@/features/admin/api/admin-api";
import { shortId } from "@/features/admin/utils/audit-format";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  SearchIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { fill, isolate } from "@/shared/utils/session-format";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";

// Teacher assignments (Figma "Platform Admin", section 6, FE-14, FR-ADM-001): Default, Assign
// dialog, Conflict, Success and Empty. The API (BE-08) gives one teacher one child, so each row is
// a child "one-to-one" with their tutor. The design's classes, ages, schools, lead and assistant
// roles, "Tell the class's parents", pending invitations and the lists to pick a teacher and a
// child from have no API yet: the dialog takes the two account ids, and the School filter is drawn
// but cannot be used. Search and the two orders work on the list the API returns.

export type Data = { assignments: ApiResult<{ assignments: TeacherAssignment[] }> };

/** What the last change did, shown over the table. */
export type Notice =
  | { kind: "assigned" | "changed" | "removed" | "undone"; assignment: TeacherAssignment }
  /** The new teacher was assigned, but the old assignment could not be ended. */
  | { kind: "changedHalf"; assignment: TeacherAssignment; old: TeacherAssignment }
  | { kind: "alreadyEnded" }
  | { kind: "failed" };

type Order = "child" | "teacher";

export const PAGE_SIZE = 20;

/** The assignment's names, or short ids while the API sends no names. */
export const names = {
  teacher: (a: TeacherAssignment) => a.teacherName || shortId(a.teacherId),
  child: (a: TeacherAssignment) => a.childName || shortId(a.childId),
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

/** Search (the names and ids the list holds), the School filter, and the two orders. */
export function Filters({
  search,
  order,
  onSearch,
  onOrder,
}: {
  search: string;
  order: Order;
  onSearch: (value: string) => void;
  onOrder: (value: Order) => void;
}) {
  const { dict } = useI18n();
  const t = dict.admin.assignments;
  const chip = (active: boolean) =>
    `min-h-12 rounded-full border-2 px-5 leading-6 font-bold ${FOCUS_RING} ${
      active
        ? "border-primary bg-secondary text-on-secondary"
        : "border-control bg-surface text-ink"
    }`;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-2">
          <label htmlFor="assignments-search" className="leading-6 font-bold text-ink">
            {t.search}
          </label>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
            <input
              id="assignments-search"
              type="search"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
              placeholder={t.searchHint}
              className="min-h-control w-full rounded-control border-2 border-control bg-surface ps-12 pe-4 text-body leading-6 font-medium text-ink placeholder:text-ink-muted"
            />
          </div>
        </div>
        <div className="sm:w-60">
          <SelectField
            id="assignments-school"
            label={t.school}
            disabled
            value=""
            onChange={() => undefined}
            options={[{ value: "", label: t.allSchools }]}
          />
        </div>
      </div>
      <div role="group" aria-label={t.orderLabel} className="flex flex-wrap gap-3">
        <button
          type="button"
          aria-pressed={order === "child"}
          onClick={() => onOrder("child")}
          className={chip(order === "child")}
        >
          {t.byClass}
        </button>
        <button
          type="button"
          aria-pressed={order === "teacher"}
          onClick={() => onOrder("teacher")}
          className={chip(order === "teacher")}
        >
          {t.byTeacher}
        </button>
      </div>
    </div>
  );
}

const CELL = "px-4 py-3 align-middle";

const LINK = `rounded-sm leading-6 font-bold text-primary underline underline-offset-4 hover:text-primary-hover ${FOCUS_RING}`;

/** One child and their tutor: the design's "one-to-one" row. */
export function Row({
  assignment,
  onChange,
  onRemove,
}: {
  assignment: TeacherAssignment;
  onChange: () => void;
  onRemove: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.assignments;
  const teacher = names.teacher(assignment);
  const child = names.child(assignment);

  return (
    <tr className="border-t border-line">
      <td className={`${CELL} text-sm leading-5 font-bold text-ink`}>
        {fill(t.childRow, { child: isolate(child) })}
      </td>
      <td className={`${CELL} text-sm leading-5 font-medium text-ink`}>{t.noAges}</td>
      <td className={`${CELL} text-sm leading-5 font-medium text-ink`}>
        {formatNumber(locale, 1)}
      </td>
      <td className={CELL}>
        <span className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-sm font-medium text-on-secondary"
          >
            {assignment.teacherName ? initials(assignment.teacherName) : <UserIcon />}
          </span>
          <span className="flex flex-col">
            <bdi className="text-sm leading-5 font-bold text-ink">{teacher}</bdi>
            <span className="text-sm leading-5 font-medium text-ink-muted">{t.tutor}</span>
          </span>
        </span>
      </td>
      <td className={CELL}>
        <span className="inline-flex items-center gap-1.5 rounded-sm bg-success-tint px-2 py-1 text-sm leading-5 font-medium text-success">
          <UserIcon className="size-4 shrink-0" />
          {t.assigned}
        </span>
      </td>
      <td className={CELL}>
        <span className="flex justify-end gap-5">
          <button
            type="button"
            onClick={onChange}
            aria-label={fill(t.changeLabel, { child })}
            className={LINK}
          >
            {t.change}
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={fill(t.removeLabel, { teacher, child })}
            className={LINK}
          >
            {t.remove}
          </button>
        </span>
      </td>
    </tr>
  );
}

/** "6 of 6" and the pages, 20 rows each. */
export function Pager({
  shown,
  page,
  pages,
  onPage,
}: {
  shown: number;
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.assignments;
  const from = shown === 0 ? 0 : Math.min(shown, page * PAGE_SIZE);
  const arrow = `grid size-10 place-items-center rounded-control text-primary hover:bg-surface-muted disabled:text-ink-muted disabled:hover:bg-transparent ${FOCUS_RING}`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line px-4 py-3">
      <span className="text-sm leading-5 font-medium text-ink-muted">
        {fill(t.showing, { shown: formatNumber(locale, from), total: formatNumber(locale, shown) })}
      </span>
      <nav aria-label={t.pagesLabel} className="flex items-center gap-2">
        <button
          type="button"
          aria-label={t.previous}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className={arrow}
        >
          <ChevronBackIcon />
        </button>
        <span
          aria-current="page"
          className="grid size-10 place-items-center rounded-control bg-secondary text-sm font-bold text-on-secondary"
        >
          {formatNumber(locale, page)}
        </span>
        <button
          type="button"
          aria-label={t.next}
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          className={arrow}
        >
          <ChevronForwardIcon />
        </button>
      </nav>
    </div>
  );
}

/** The design's Success banner, and what the other changes did. "Undo" ends a new assignment. */
export function NoticeBanner({
  notice,
  all,
  onUndo,
  onClose,
}: {
  notice: Notice;
  all: TeacherAssignment[];
  onUndo: (next: Notice) => void;
  onClose: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.admin.assignments.notices;
  const [working, setWorking] = useState(false);

  if (notice.kind === "alreadyEnded" || notice.kind === "failed") {
    const failed = notice.kind === "failed";
    return (
      <AlertBanner
        tone={failed ? "danger" : "info"}
        title={failed ? t.failedTitle : t.endedTitle}
        action={
          <Button variant="ghost" onClick={onClose}>
            {t.dismiss}
          </Button>
        }
      >
        {failed ? t.failedBody : t.endedBody}
      </AlertBanner>
    );
  }

  // The list read after the change has the names the new assignment came back without.
  const made = notice.assignment;
  const assignment = all.find((a) => a.id === made.id) ?? made;
  const values = {
    teacher: isolate(names.teacher(assignment)),
    child: isolate(names.child(assignment)),
  };

  async function undo() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setWorking(true);
    const ended = await endAssignment(session.token, assignment.id);
    setWorking(false);
    onUndo(ended.ok ? { kind: "undone", assignment } : { kind: "failed" });
  }

  if (notice.kind === "changedHalf") {
    return (
      <AlertBanner tone="warning" title={fill(t.changedTitle, values)}>
        {fill(t.changedHalf, { old: isolate(names.teacher(notice.old)) })}
      </AlertBanner>
    );
  }

  const title = fill(
    notice.kind === "removed"
      ? t.removedTitle
      : notice.kind === "undone"
        ? t.undoneTitle
        : notice.kind === "changed"
          ? t.changedTitle
          : t.assignedTitle,
    values,
  );
  const body =
    notice.kind === "removed" ? t.removedBody : notice.kind === "undone" ? "" : t.assignedBody;

  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-control border border-success bg-success-tint/40 px-4 py-3"
    >
      <CircleCheckIcon className="mt-0.5 size-6 shrink-0 text-success" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="leading-6 font-bold text-success">{title}</p>
        {body && <p className="text-sm leading-[22px] font-medium text-ink">{body}</p>}
        {notice.kind === "assigned" && (
          <button
            type="button"
            disabled={working}
            onClick={() => void undo()}
            className={`w-fit ${LINK} disabled:text-ink-muted`}
          >
            {t.undo}
          </button>
        )}
      </div>
    </div>
  );
}
