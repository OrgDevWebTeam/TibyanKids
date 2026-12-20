import { AlertBanner, Button, Dialog, EmptyState, SelectField, TextField } from "@tibyan/ui";
import { useMemo, useState } from "react";
import type { AssignmentFilters } from "./users-layout";
import { useLoaderData, useOutletContext, useRevalidator } from "react-router";
import { PageTitle } from "@/components/page-title";
import {
  type AssignProblem,
  type TeacherAssignment,
  assignProblem,
  createAssignment,
  endAssignment,
  isObjectId,
  listAssignments,
} from "@/features/admin/admin-api";
import { shortId } from "@/features/admin/audit-format";
import {
  CheckIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  InboxIcon,
  LockIcon,
  SearchIcon,
  TriangleAlertIcon,
  UserIcon,
  UserPlusIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { TEACHER_CARD, TeacherPageHeader } from "@/features/dashboard/teacher-frame";
import { fill, isolate } from "@/features/sessions/session-format";
import { formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// Teacher assignments (Figma "Platform Admin", section 6, FE-14, FR-ADM-001): Default, Assign
// dialog, Conflict, Success and Empty. The API (BE-08) gives one teacher one child, so each row is
// a child "one-to-one" with their tutor. The design's classes, ages, schools, lead and assistant
// roles, "Tell the class's parents", pending invitations and the lists to pick a teacher and a
// child from have no API yet: the dialog takes the two account ids, and the School filter is drawn
// but cannot be used. Search and the two orders work on the list the API returns.

type Data = { assignments: ApiResult<{ assignments: TeacherAssignment[] }> };

export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return { assignments: await listAssignments(session.token) };
}

/** What the last change did, shown over the table. */
type Notice =
  | { kind: "assigned" | "changed" | "removed" | "undone"; assignment: TeacherAssignment }
  /** The new teacher was assigned, but the old assignment could not be ended. */
  | { kind: "changedHalf"; assignment: TeacherAssignment; old: TeacherAssignment }
  | { kind: "alreadyEnded" }
  | { kind: "failed" };

type Order = "child" | "teacher";

const PAGE_SIZE = 20;

/** The assignment's names, or short ids while the API sends no names. */
const names = {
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

export function Component() {
  const { assignments } = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const t = dict.admin.assignments;
  const revalidator = useRevalidator();
  const { search, setSearch, order, setOrder, page, setPage } =
    useOutletContext<AssignmentFilters>();
  const [assigning, setAssigning] = useState<{ replacing?: TeacherAssignment } | null>(null);
  const [removing, setRemoving] = useState<TeacherAssignment | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const all = useMemo(() => (assignments.ok ? assignments.data.assignments : []), [assignments]);
  const rows = useMemo(() => {
    const text = search.trim().toLowerCase();
    const found = text
      ? all.filter((a) =>
          [a.teacherName, a.childName, a.teacherId, a.childId].some((value) =>
            value?.toLowerCase().includes(text),
          ),
        )
      : all;
    const key = (a: TeacherAssignment) =>
      order === "teacher" ? `${names.teacher(a)} ${names.child(a)}` : names.child(a);
    return [...found].sort((a, b) => key(a).localeCompare(key(b), locale));
  }, [all, search, order, locale]);

  const forbidden = !assignments.ok && assignments.error.kind === "forbidden";
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);

  function done(next: Notice) {
    setNotice(next);
    setAssigning(null);
    setRemoving(null);
    void revalidator.revalidate();
  }

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader
        title={t.title}
        subtitle={assignments.ok ? plural(locale, all.length, t.count) : ""}
      >
        {!forbidden && (
          <Button disabled={!assignments.ok} onClick={() => setAssigning({})}>
            <UserPlusIcon className="size-5 shrink-0" />
            {t.assign}
          </Button>
        )}
      </TeacherPageHeader>

      {forbidden ? (
        <section className={`${TEACHER_CARD} min-h-[320px] items-center justify-center`}>
          <EmptyState icon={<LockIcon />} title={t.deniedTitle} description={t.deniedBody} />
        </section>
      ) : !assignments.ok ? (
        <AlertBanner
          tone="danger"
          title={t.errorTitle}
          action={
            <Button
              variant="ghost"
              loading={revalidator.state === "loading"}
              onClick={() => void revalidator.revalidate()}
            >
              {t.retry}
            </Button>
          }
        >
          {t.errorBody}
        </AlertBanner>
      ) : (
        <>
          <Filters
            search={search}
            order={order}
            onSearch={(value) => {
              setSearch(value);
              setPage(1);
            }}
            onOrder={(value) => {
              setOrder(value);
              setPage(1);
            }}
          />
          {notice && (
            <NoticeBanner notice={notice} all={all} onUndo={done} onClose={() => setNotice(null)} />
          )}
          {all.length === 0 ? (
            <section className={`${TEACHER_CARD} min-h-[320px] items-center justify-center`}>
              <EmptyState
                icon={<InboxIcon />}
                title={t.emptyTitle}
                description={t.emptyBody}
                action={<Button onClick={() => setAssigning({})}>{t.assign}</Button>}
              />
            </section>
          ) : (
            <section className={`${TEACHER_CARD} gap-0 overflow-hidden p-0 lg:p-0`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] border-collapse text-start">
                  <thead className="bg-surface-muted">
                    <tr>
                      {[t.columns.child, t.columns.ages, t.columns.children, t.columns.teacher].map(
                        (column) => (
                          <th
                            key={column}
                            scope="col"
                            className="px-4 py-3 text-start text-sm leading-5 font-bold text-ink-muted"
                          >
                            {column}
                          </th>
                        ),
                      )}
                      <th
                        scope="col"
                        className="px-4 py-3 text-start text-sm leading-5 font-bold text-ink-muted"
                      >
                        {t.columns.status}
                      </th>
                      <th scope="col" className="px-4 py-3">
                        <span className="sr-only">{t.columns.actions}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr className="border-t border-line">
                        <td
                          colSpan={6}
                          className="px-4 py-8 text-center font-medium text-ink-muted"
                        >
                          {t.noMatch}
                        </td>
                      </tr>
                    ) : (
                      rows
                        .slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
                        .map((assignment) => (
                          <Row
                            key={assignment.id}
                            assignment={assignment}
                            onChange={() => setAssigning({ replacing: assignment })}
                            onRemove={() => setRemoving(assignment)}
                          />
                        ))
                    )}
                  </tbody>
                </table>
              </div>
              <Pager shown={rows.length} page={current} pages={pages} onPage={setPage} />
            </section>
          )}
        </>
      )}

      {assigning && (
        <AssignDialog
          replacing={assigning.replacing}
          onClose={() => setAssigning(null)}
          onDone={done}
        />
      )}
      {removing && (
        <RemoveDialog assignment={removing} onClose={() => setRemoving(null)} onDone={done} />
      )}
    </>
  );
}

/** Search (the names and ids the list holds), the School filter, and the two orders. */
function Filters({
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
function Row({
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
function Pager({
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
function NoticeBanner({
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

/**
 * Assign dialog: the teacher, "Assign to" (one child; a class has no API yet) and the child. When
 * the API refuses, the design's Conflict box says why and Assign waits for a change. "Change"
 * opens it for a row's child: the new teacher is assigned first, then the old assignment ends.
 */
function AssignDialog({
  replacing,
  onClose,
  onDone,
}: {
  replacing?: TeacherAssignment;
  onClose: () => void;
  onDone: (next: Notice) => void;
}) {
  const { dict } = useI18n();
  const t = dict.admin.assignments;
  const d = t.dialog;
  const [teacherId, setTeacherId] = useState("");
  const [childId, setChildId] = useState(replacing?.childId ?? "");
  const [problem, setProblem] = useState<AssignProblem | null>(null);
  const [left, setLeft] = useState({ teacher: false, child: false });
  const [working, setWorking] = useState(false);

  const ids = { teacherId: teacherId.trim(), childId: childId.trim() };
  const wrong = (value: string, shown: boolean) =>
    (shown && value !== "" && !isObjectId(value)) || problem === "invalid";
  const teacherError =
    problem === "teacher"
      ? d.noTeacher
      : wrong(ids.teacherId, left.teacher)
        ? d.idError
        : undefined;
  const childError =
    problem === "child" ? d.noChild : wrong(ids.childId, left.child) ? d.idError : undefined;
  const conflict = problem === "consent" || problem === "duplicate" ? problem : null;
  const ready = isObjectId(ids.teacherId) && isObjectId(ids.childId) && conflict === null;

  async function submit() {
    if (!ready) return;
    const session = getSession();
    if (session.status !== "signed-in") return;
    setWorking(true);
    setProblem(null);
    const made = await createAssignment(session.token, ids);
    if (!made.ok) {
      setWorking(false);
      setProblem(assignProblem(made.error));
      return;
    }
    const assignment = made.data.assignment;
    if (!replacing) {
      onDone({ kind: "assigned", assignment });
      return;
    }
    const ended = await endAssignment(session.token, replacing.id);
    onDone(
      ended.ok
        ? { kind: "changed", assignment }
        : { kind: "changedHalf", assignment, old: replacing },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={replacing ? fill(d.changeTitle, { child: isolate(names.child(replacing)) }) : d.title}
      closeLabel={d.close}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {d.cancel}
          </Button>
          <Button loading={working} disabled={!ready} onClick={() => void submit()}>
            <CheckIcon className="size-5 shrink-0" />
            {d.confirm}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          id="assign-teacher"
          label={d.teacher}
          hint={d.teacherHint}
          value={teacherId}
          autoComplete="off"
          spellCheck={false}
          error={teacherError}
          onBlur={() => setLeft((was) => ({ ...was, teacher: true }))}
          onChange={(event) => {
            setTeacherId(event.target.value);
            setProblem(null);
          }}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 leading-6 font-bold text-ink">{d.assignTo}</legend>
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 leading-6 font-bold text-ink-muted">
              <input type="radio" name="assign-to" disabled className="size-5" />
              {d.aClass}
            </label>
            <label className="flex items-center gap-2 leading-6 font-bold text-ink">
              <input
                type="radio"
                name="assign-to"
                defaultChecked
                className="size-5 accent-primary"
              />
              {d.oneChild}
            </label>
          </div>
        </fieldset>
        <TextField
          id="assign-child"
          label={d.child}
          hint={replacing ? undefined : d.childHint}
          value={childId}
          readOnly={Boolean(replacing)}
          autoComplete="off"
          spellCheck={false}
          error={childError}
          onBlur={() => setLeft((was) => ({ ...was, child: true }))}
          onChange={(event) => {
            setChildId(event.target.value);
            setProblem(null);
          }}
        />
        {replacing && (
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(d.replaces, { teacher: isolate(names.teacher(replacing)) })}
          </p>
        )}
        {conflict && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-control border border-s-4 border-warning-fill bg-warning-tint/40 p-4"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-warning-fill text-ink">
              <TriangleAlertIcon className="size-5" />
            </span>
            <div className="flex flex-col gap-1">
              <p className="leading-6 font-bold text-warning">{d[conflict].title}</p>
              <p className="leading-6 font-medium text-ink">{d[conflict].body}</p>
            </div>
          </div>
        )}
        {problem === "other" && (
          <AlertBanner tone="danger" title={d.failedTitle}>
            {d.failedBody}
          </AlertBanner>
        )}
        {conflict && (
          <p className="flex items-center justify-end gap-2 text-sm leading-5 font-medium text-ink-muted">
            <LockIcon className="size-4 shrink-0" />
            {d.resolve}
          </p>
        )}
      </form>
    </Dialog>
  );
}

/** "Remove": ends the assignment after the admin confirms, with its weekly lessons. */
function RemoveDialog({
  assignment,
  onClose,
  onDone,
}: {
  assignment: TeacherAssignment;
  onClose: () => void;
  onDone: (next: Notice) => void;
}) {
  const { dict } = useI18n();
  const t = dict.admin.assignments;
  const r = t.removeDialog;
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const values = {
    teacher: isolate(names.teacher(assignment)),
    child: isolate(names.child(assignment)),
  };

  async function remove() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setWorking(true);
    setFailed(false);
    const ended = await endAssignment(session.token, assignment.id);
    setWorking(false);
    if (ended.ok) {
      onDone({ kind: "removed", assignment });
    } else if (ended.error.kind === "conflict" || ended.error.kind === "not-found") {
      onDone({ kind: "alreadyEnded" });
    } else {
      setFailed(true);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={fill(r.title, values)}
      closeLabel={t.dialog.close}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t.dialog.cancel}
          </Button>
          <Button variant="danger" loading={working} onClick={() => void remove()}>
            {r.confirm}
          </Button>
        </>
      }
    >
      <p className="leading-6 font-medium text-ink">{fill(r.body, values)}</p>
      {failed && (
        <AlertBanner tone="danger" title={t.dialog.failedTitle}>
          {t.dialog.failedBody}
        </AlertBanner>
      )}
    </Dialog>
  );
}
