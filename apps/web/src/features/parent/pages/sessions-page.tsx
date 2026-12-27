import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import {
  type UpcomingLesson,
  canCancel,
  canJoin,
  nextCancelClose,
  upcomingFirst,
} from "@/shared/utils/family-sessions";
import { type FamilyGroupSession } from "@/features/parent/utils/group-sessions";
import { openMeet } from "@/shared/utils/open-meet";
import { SessionCard } from "@/shared/components/session-card";
import {
  fill,
  formatTime,
  formatTimeRange,
  isolate,
  shortDay,
} from "@/shared/utils/session-format";
import { VideoIcon } from "@/shared/components/session-icons";
import { useFamilySessions } from "@/features/parent/hooks/use-family-sessions";
import { useGroupSessions } from "@/features/parent/hooks/use-group-sessions";
import { useNewNotes } from "@/features/parent/hooks/use-new-notes";
import { toMinute } from "@/shared/utils/weekly-time";
import { canBook } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { CancelSession } from "@/features/parent/components/cancel-session";
import { GroupSessionsSection } from "@/features/parent/components/group-sessions-section";
import {
  SESSIONS_CARD,
  SessionsHeader,
  useBookLabel,
} from "@/features/parent/components/sessions-header";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import { ReviewTeacherCard } from "@/features/parent/components/review-teacher-card";
import { TeacherNotesCard } from "@/features/parent/components/teacher-notes-card";

// Sessions (Figma "Parent Dashboard", section 14: Overview (Upcoming), FE-09): the family's
// group sessions and one-to-one sessions, every child's together, with the way to book one and how
// joining works.
// Join opens the lesson's Google Meet link (docs/contracts/lessons.md). The notice that a lesson
// starts is in the bell (lesson-notice-row.tsx). Past sessions are
// their own page (past-sessions-page.tsx).

// Join unlocks 15 minutes before a lesson and locks when it ends: the page looks at the clock
// this often, so it does without a reload.
const CLOCK_MS = 30_000;

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const { kids, lessonNotices, plan } = useDashboard();
  const bookLabel = useBookLabel();
  const canBookMore = canBook(
    plan,
    kids.map((kid) => kid.id),
  );
  const { state, reload, cancel, join } = useFamilySessions(kids);
  const groups = useGroupSessions(kids);
  const reloadGroups = groups.reload;
  const notes = useNewNotes(kids);
  const [now, setNow] = useState(() => new Date());
  // A new notice can be the teacher's cancelling: the lessons are read again.
  const unread = lessonNotices.inbox?.unread;
  const knownUnread = useRef(unread);
  useEffect(() => {
    const before = knownUnread.current;
    knownUnread.current = unread;
    if (before !== undefined && unread !== undefined && unread > before) {
      void reload(true);
      void reloadGroups(true);
    }
  }, [unread, reload, reloadGroups]);
  // Another plan, or the admin changed this one: which seats it has is read again.
  const knownPlan = useRef(plan);
  useEffect(() => {
    if (knownPlan.current === plan) return;
    knownPlan.current = plan;
    void reloadGroups(true);
  }, [plan, reloadGroups]);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, CLOCK_MS);
    // Back on the tab, the clock is read again at once (Dev note · Cancel session availability).
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  // Cancel turns off right at 15 minutes before a lesson, not up to CLOCK_MS later.
  const bookings = state.status === "ready" ? state.family.bookings : undefined;
  const cancelCloses = bookings && nextCancelClose(bookings, now)?.getTime();
  useEffect(() => {
    if (cancelCloses === undefined) return;
    const timer = window.setTimeout(
      () => setNow(new Date()),
      Math.max(0, cancelCloses - Date.now()) + 50,
    );
    return () => window.clearTimeout(timer);
  }, [cancelCloses]);
  // The lesson whose link is on its way, and whether the last Join failed.
  const [joiningId, setJoiningId] = useState<string>();
  const [joinFailed, setJoinFailed] = useState(false);
  const [cancelling, setCancelling] = useState<UpcomingLesson>();
  // Cancelled on this visit: only the alert says so. The cancelled date's card is gone (the
  // weekly lesson shows its next date), for the teacher too.
  const [cancelled, setCancelled] = useState<UpcomingLesson[]>([]);
  const [cancelledGroup, setCancelledGroup] = useState<FamilyGroupSession>();
  // Booking ends here (Book a one-to-one session sends `booked`): screen readers hear it.
  const booked = (useLocation().state as { booked?: boolean } | null)?.booked === true;
  const announcement = booked ? t.booked : "";
  // A cancelled session's card leaves the page with its button: focus goes to the list instead,
  // once the dialog has closed (its own effect runs first and gives focus back to the button).
  const listHeading = useRef<HTMLHeadingElement>(null);
  const [focusList, setFocusList] = useState(false);
  useEffect(() => {
    if (!focusList) return;
    listHeading.current?.focus();
    setFocusList(false);
  }, [focusList]);

  const childName = (childId: string) => kids.find((kid) => kid.id === childId)?.name ?? "";
  const teacherName = (teacherId?: string) =>
    (state.status === "ready" &&
      state.family.teachers.find((teacher) => teacher.id === teacherId)?.name) ||
    t.teacherFallback;

  async function openLesson(booking: UpcomingLesson["booking"]) {
    setJoinFailed(false);
    setJoiningId(booking.id);
    const opened = await openMeet(() => join(booking));
    setJoiningId(undefined);
    if (!opened) setJoinFailed(true);
  }

  function cancelDetails({ booking, day, start, end }: UpcomingLesson) {
    const teacher = teacherName(booking.teacherId);
    const child = childName(booking.childId);
    return {
      teacherName: teacher,
      ...(booking.subject
        ? { subject: fill(t.confirm.oneToOne, { subject: t.subjects[booking.subject] }) }
        : {}),
      forWhom: child,
      when: fill(t.cancelDialog.whenValue, {
        day: shortDay(locale, day),
        time: formatTimeRange(locale, start, end),
      }),
      note: fill(t.cancelDialog.note, { teacher: isolate(teacher), child: isolate(child) }),
    };
  }

  const lastCancelled = cancelled[0];
  // The lessons that are on, soonest first. A cancelled date leaves the list at once.
  const lessons =
    state.status === "ready"
      ? upcomingFirst(state.family.bookings, now, state.family.familyTimeZone).map((lesson) => ({
          ...lesson,
          cancelled: false,
        }))
      : [];

  return (
    <>
      <PageTitle title={t.title} />
      <SessionsHeader tab="upcoming">
        {/* Alert · Session cancelled (success), between the header and the tabs. The design's "View
            receipt" link is left out: sessions have no receipt yet. */}
        {lastCancelled && (
          <AlertBanner tone="success" title={t.cancelDialog.doneTitle}>
            {fill(t.cancelDialog.doneBody, {
              teacher: isolate(teacherName(lastCancelled.booking.teacherId)),
              child: isolate(childName(lastCancelled.booking.childId)),
              when: fill(t.cancelDialog.doneWhen, {
                day: shortDay(locale, lastCancelled.day),
                time: formatTime(locale, toMinute(lastCancelled.start)),
              }),
            })}
          </AlertBanner>
        )}

        {cancelledGroup && (
          <AlertBanner tone="success" title={t.cancelDialog.doneTitle}>
            {fill(t.group.cancelled, { title: isolate(cancelledGroup.title) })}
          </AlertBanner>
        )}

        {/* A Join that failed (not in the design: the text is ours). */}
        {joinFailed && <AlertBanner tone="danger">{t.joinFailed}</AlertBanner>}
      </SessionsHeader>

      <p className="sr-only" role="status">
        {announcement}
      </p>

      {/* Content: the sessions, and the 400px rail beside them from 1280px (under them before);
          24px apart, 16px on phones. */}
      <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start">
        <div className="flex flex-col gap-4 lg:gap-6">
          <GroupSessionsSection
            groups={groups}
            kids={kids}
            plan={plan}
            timeZone={state.status === "ready" ? state.family.familyTimeZone : undefined}
            failed={state.status === "failed"}
            onRetry={() => {
              void reload();
              void reloadGroups();
            }}
            now={now}
            onJoined={(opened) => setJoinFailed(!opened)}
            onCancelled={setCancelledGroup}
          />
          <section aria-labelledby="one-to-one-sessions" className={SESSIONS_CARD}>
            <h2
              ref={listHeading}
              id="one-to-one-sessions"
              tabIndex={-1}
              className="leading-[22px] font-bold text-ink focus:outline-none"
            >
              {t.yourSessions}
            </h2>

            {state.status === "loading" && (
              <div aria-busy="true" className="flex flex-col gap-4">
                <Skeleton className="h-[168px] w-full" />
                <Skeleton className="h-[168px] w-full" />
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

            {state.status === "ready" && lessons.length === 0 && (
              <p className="text-sm leading-[22px] font-medium text-ink-muted">
                {canBookMore ? t.noSessions : dict.planLimit.noneBooked}
              </p>
            )}

            {state.status === "ready" && lessons.length > 0 && (
              <ul className="flex flex-col gap-4">
                {lessons.map((lesson) => (
                  <SessionCard
                    key={`${lesson.booking.id}-${lesson.booking.nextLesson?.date ?? ""}-${lesson.cancelled}`}
                    t={t}
                    locale={locale}
                    booking={lesson.booking}
                    day={lesson.day}
                    start={lesson.start}
                    end={lesson.end}
                    teacherName={teacherName(lesson.booking.teacherId)}
                    childName={childName(lesson.booking.childId)}
                    canCancel={canCancel(lesson)}
                    onCancel={() => setCancelling(lesson)}
                    canJoin={!lesson.cancelled && canJoin(lesson)}
                    joining={joiningId === lesson.booking.id}
                    onJoin={(booking) => void openLesson(booking)}
                    bookAgain={
                      lesson.cancelled ? (
                        <Link
                          to={`/${locale}/dashboard/sessions/book`}
                          className={`${buttonClasses("secondary", "md", true)} lg:w-auto`}
                        >
                          {t.bookAgain}
                        </Link>
                      ) : undefined
                    }
                  />
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-4 lg:gap-6">
          <section aria-labelledby="book-one-to-one" className={SESSIONS_CARD}>
            <h2 id="book-one-to-one" className="leading-[22px] font-bold text-ink">
              {t.oneToOne.title}
            </h2>
            <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {canBookMore
                ? t.oneToOne.body
                : plan?.limits.oneToOne === 0
                  ? dict.planLimit.noSessions
                  : dict.planLimit.sessionsUsed}
            </p>
            <Link
              to={`/${locale}/dashboard/sessions/book`}
              className={buttonClasses("secondary", "md", true)}
            >
              {bookLabel}
            </Link>
          </section>

          <TeacherNotesCard notes={notes} nameOf={childName} />

          <ReviewTeacherCard kids={kids} plan={plan} />

          {/* On phones How joining works comes first, after the notes, as in the Mobile frames. */}
          <section
            aria-labelledby="how-joining-works"
            className={`${SESSIONS_CARD} max-xl:order-first`}
          >
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
                <VideoIcon />
              </span>
              <h2 id="how-joining-works" className="leading-[22px] font-bold text-ink">
                {t.joining.title}
              </h2>
            </div>
            <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {t.joining.body}
            </p>
          </section>
        </div>
      </div>

      <CancelSession
        details={cancelling && cancelDetails(cancelling)}
        onCancel={() =>
          cancelling ? cancel(cancelling.booking) : Promise.resolve({ ok: true, data: undefined })
        }
        onClose={(done) => {
          const lesson = cancelling;
          setCancelling(undefined);
          if (!done || !lesson) return;
          setCancelled((current) => [lesson, ...current]);
          setFocusList(true);
        }}
      />
    </>
  );
}
