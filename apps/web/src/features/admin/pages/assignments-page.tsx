import { AlertBanner, Button, EmptyState } from "@tibyan/ui";
import { useMemo, useState } from "react";
import type { AssignmentFilters } from "./users-layout";
import { useLoaderData, useOutletContext, useRevalidator } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { type TeacherAssignment, listAssignments } from "@/features/admin/api/admin-api";
import { InboxIcon, LockIcon, UserPlusIcon } from "@/shared/components/dashboard-icons";
import { TEACHER_CARD, TeacherPageHeader } from "@/shared/components/teacher-frame";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import {
  type Data,
  type Notice,
  PAGE_SIZE,
  names,
  Filters,
  Row,
  Pager,
  NoticeBanner,
} from "@/features/admin/components/assignments/assignment-parts";
import {
  AssignDialog,
  RemoveDialog,
} from "@/features/admin/components/assignments/assignment-dialogs";

// Teacher assignments (Figma "Platform Admin", section 6, FE-14, FR-ADM-001): Default, Assign
// dialog, Conflict, Success and Empty. The API (BE-08) gives one teacher one child, so each row is
// a child "one-to-one" with their tutor. The design's classes, ages, schools, lead and assistant
// roles, "Tell the class's parents", pending invitations and the lists to pick a teacher and a
// child from have no API yet: the dialog takes the two account ids, and the School filter is drawn
// but cannot be used. Search and the two orders work on the list the API returns.

/** Reads the teachers and their children. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return { assignments: await listAssignments(session.token) };
}

/** Which teacher each child has. */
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
              <ResizableTable
                name="assignments"
                className="w-full min-w-[880px] border-collapse text-start"
              >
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
                      <td colSpan={6} className="px-4 py-8 text-center font-medium text-ink-muted">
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
              </ResizableTable>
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
