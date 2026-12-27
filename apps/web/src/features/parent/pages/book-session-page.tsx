import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { PlanButton } from "@/shared/components/plan-limit";
import { PickTimeDialog } from "@/features/parent/components/sessions/pick-time";
import { type BookableChild } from "@/features/parent/components/sessions/pick-time-fields";
import { type FamilyTeacher, forChild } from "@/shared/utils/family-sessions";
import {
  filterTeachers,
  NO_FILTER,
  slotToBook,
  subjectToBook,
} from "@/features/parent/utils/teacher-filter";
import { TeacherFilterCard } from "@/features/parent/components/sessions/teacher-filter-card";
import { TeacherProfile } from "@/features/parent/components/sessions/teacher-profile";
import { useFamilySessions } from "@/features/parent/hooks/use-family-sessions";
import { type FreeTime, zonedNow } from "@/shared/utils/weekly-time";
import { canBook, isFree } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import { NeedChildDialog } from "@/features/parent/components/need-child-dialog";
import { BookHeader, FoundTeachers } from "@/features/parent/components/sessions/found-teachers";

// Book a one-to-one session (Figma "Parent Dashboard", section 14, FE-09): every teacher of the
// family's children, soonest free first, each with About (Teacher profile) and Book. Book and Pick
// another time open the same pop-up (Figma "Sessions · Pick another time"): the calendar, the day's
// free times and the child, with Book sending the request to the teacher. Book starts on the
// teacher's soonest free time, or the filter's. The teacher shown in About stays in the page's
// history entry, never in the address.

/** Which teacher About shows, kept in the history entry (`location.state`). */
type AboutState = { teacher?: string } | null;

/** Books a session with a teacher. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const { kids, child: chosenChild, plan } = useDashboard();
  const { state, reload, book } = useFamilySessions(kids);
  const navigate = useNavigate();
  const location = useLocation();
  const aboutId = (location.state as AboutState)?.teacher;
  const sessionsPath = `/${locale}/dashboard/sessions`;

  // The teacher whose calendar is open, by id, so it shows the latest free times, and the time
  // chosen first.
  const [pickingId, setPickingId] = useState<string>();
  const [initial, setInitial] = useState<FreeTime>();
  const [pickMode, setPickMode] = useState<"free" | "any">("free");
  const [needsChild, setNeedsChild] = useState(false);

  const [filter, setFilter] = useState(NO_FILTER);

  const now = new Date();
  const family = state.status === "ready" ? state.family : undefined;
  const minutes = family?.bookingMinutes ?? 30;
  /** The children a teacher teaches, the one chosen in the sidebar first. */
  const childrenOf = (teacher: FamilyTeacher): BookableChild[] =>
    kids
      .filter((kid) => teacher.childIds.includes(kid.id))
      .map((kid) => ({ id: kid.id, name: kid.name }));
  /** The one chosen in the sidebar, of those the plan has a session left for if there are any. */
  function firstChild(teacher: FamilyTeacher) {
    const all = childrenOf(teacher);
    const left = all.filter((kid) => canBook(plan, [kid.id]));
    const open = left.length > 0 ? left : all;
    return open.find((kid) => kid.id === chosenChild?.id) ?? open[0];
  }
  const noneLeft = !canBook(
    plan,
    kids.map((kid) => kid.id),
  );
  /** The way to the plans, for a teacher nobody has a session left with. */
  const bookInstead = (teacher: FamilyTeacher, className: string) =>
    canBook(plan, teacher.childIds) ? undefined : (
      <PlanButton free={isFree(plan)} className={className} />
    );

  // Every time on the page is one the child Book is for can have.
  const teachers = (family?.teachers ?? []).map((teacher) =>
    forChild(teacher, firstChild(teacher)?.id),
  );
  const found = filterTeachers(teachers, filter, now);
  const about = teachers.find((teacher) => teacher.id === aboutId);
  const picking = teachers.find((teacher) => teacher.id === pickingId);

  // Book: the teacher's free times only. Pick another time: any hour of the day. With no child
  // to book for, both ask for one first.
  function openBook(teacher: FamilyTeacher) {
    if (teacher.childIds.length === 0) return setNeedsChild(true);
    setInitial(slotToBook(teacher, filter, new Date()));
    setPickMode("free");
    setPickingId(teacher.id);
  }

  function openPick(teacher: FamilyTeacher) {
    if (teacher.childIds.length === 0) return setNeedsChild(true);
    setInitial(undefined);
    setPickMode("any");
    setPickingId(teacher.id);
  }

  function booked(done: boolean) {
    setPickingId(undefined);
    setInitial(undefined);
    if (done) void navigate(sessionsPath, { state: { booked: true } });
  }

  return (
    <>
      <PageTitle title={about?.name ?? (noneLeft ? dict.planLimit.teachersTitle : t.book.title)} />
      {about ? (
        <TeacherProfile
          teacher={about}
          childId={firstChild(about)?.id}
          onBack={() => void navigate(-1)}
          onBook={() => openBook(about)}
          onPick={() => openPick(about)}
          bookInstead={bookInstead(about, "")}
        />
      ) : (
        <>
          {/* Page header: Back to sessions, then the heading, 16px apart. */}
          <BookHeader sessionsPath={sessionsPath} noneLeft={noneLeft} />

          {noneLeft && (
            <AlertBanner>
              {plan?.limits.oneToOne === 0
                ? dict.planLimit.noSessions
                : dict.planLimit.sessionsUsed}
            </AlertBanner>
          )}

          {teachers.length > 0 && (
            <TeacherFilterCard
              teachers={teachers}
              minutes={minutes}
              now={now}
              today={zonedNow(now, teachers[0]?.familyTimeZone ?? "UTC").today}
              applied={filter}
              onApply={setFilter}
            />
          )}

          {state.status === "loading" && (
            <div aria-busy="true" className="grid gap-6 lg:grid-cols-2">
              <Skeleton className="h-[170px] w-full" />
              <Skeleton className="h-[170px] w-full" />
            </div>
          )}

          {state.status === "failed" && (
            <AlertBanner
              tone="danger"
              action={
                <Button variant="secondary" onClick={() => void reload()}>
                  {dict.common.retry}
                </Button>
              }
            >
              {dict.common.loadFailed}
            </AlertBanner>
          )}

          {family && (
            <FoundTeachers
              found={found}
              filter={filter}
              teachers={teachers}
              now={now}
              navigate={navigate}
              location={location}
              openBook={openBook}
              bookInstead={bookInstead}
            />
          )}
        </>
      )}

      <NeedChildDialog open={needsChild} onClose={() => setNeedsChild(false)} />

      <PickTimeDialog
        teacher={picking}
        mode={pickMode}
        initial={initial}
        kids={picking ? childrenOf(picking) : []}
        firstChildId={picking && firstChild(picking)?.id}
        subject={picking ? subjectToBook(picking, filter.subject) : null}
        minutes={minutes}
        onBook={book}
        onClose={booked}
      />
    </>
  );
}
