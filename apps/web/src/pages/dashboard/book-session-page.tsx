import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
import {
  type BookableChild,
  ConfirmBookingDialog,
  PickTimeDialog,
} from "@/features/sessions/booking-dialogs";
import { type FamilyTeacher, soonestFirst } from "@/features/sessions/family-sessions";
import { ArrowBackIcon, ChevronDownIcon, SlidersIcon } from "@/features/sessions/session-icons";
import { TeacherCard } from "@/features/sessions/teacher-card";
import { TeacherProfile } from "@/features/sessions/teacher-profile";
import { useFamilySessions } from "@/features/sessions/use-family-sessions";
import { type DaySlot, soonestFree, zonedNow } from "@/features/sessions/weekly-time";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { useDashboard } from "./dashboard-context";

// Book a one-to-one session (Figma "Parent Dashboard", section 14, FE-09): every teacher of the
// family's children, soonest free first, each with About (Teacher profile) and Book (Confirm your
// booking at the teacher's soonest free time). Pick another time opens the calendar. The teacher
// shown in About stays in the page's history entry, never in the address. The filter (subject,
// nationality, teacher, day) is drawn as designed but unavailable: the API has no teacher details
// to filter by yet.

/** Which teacher About shows, kept in the history entry (`location.state`). */
type AboutState = { teacher?: string } | null;

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const { kids, child: chosenChild } = useDashboard();
  const { state, reload, book } = useFamilySessions(kids);
  const navigate = useNavigate();
  const location = useLocation();
  const aboutId = (location.state as AboutState)?.teacher;
  const sessionsPath = `/${locale}/dashboard/sessions`;

  const [confirming, setConfirming] = useState<{ teacher: FamilyTeacher; slot: DaySlot }>();
  // The teacher whose calendar is open, by id, so it shows the latest free times.
  const [pickingId, setPickingId] = useState<string>();

  const family = state.status === "ready" ? state.family : undefined;
  const minutes = family?.bookingMinutes ?? 30;
  const about = family?.teachers.find((teacher) => teacher.id === aboutId);
  const picking = family?.teachers.find((teacher) => teacher.id === pickingId);

  /** The children a teacher teaches, the one chosen in the sidebar first. */
  const childrenOf = (teacher: FamilyTeacher): BookableChild[] =>
    kids
      .filter((kid) => teacher.childIds.includes(kid.id))
      .map((kid) => ({ id: kid.id, name: kid.name }));
  const firstChild = (teacher: FamilyTeacher) =>
    childrenOf(teacher).find((kid) => kid.id === chosenChild?.id) ?? childrenOf(teacher)[0];

  function openBook(teacher: FamilyTeacher) {
    const slot = soonestFree(teacher, minutes, zonedNow(new Date(), teacher.timeZone));
    if (slot) setConfirming({ teacher, slot });
  }

  function booked(done: boolean) {
    setConfirming(undefined);
    setPickingId(undefined);
    if (done) void navigate(sessionsPath, { state: { booked: true } });
  }

  return (
    <>
      <PageTitle title={about?.name ?? t.book.title} />
      {about ? (
        <TeacherProfile
          teacher={about}
          childId={firstChild(about)?.id}
          minutes={minutes}
          onBack={() => void navigate(-1)}
          onBook={() => openBook(about)}
          onPick={() => setPickingId(about.id)}
        />
      ) : (
        <>
          {/* Page header: Back to sessions, then the heading, 16px apart. */}
          <header className="flex flex-col gap-4">
            <Link
              to={sessionsPath}
              className="inline-flex items-center gap-1 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <ArrowBackIcon className="size-4 shrink-0 text-primary" />
              {t.book.back}
            </Link>
            <div className="flex flex-col gap-1">
              <h1 className="text-[2rem] leading-10 font-bold text-ink">{t.book.title}</h1>
              <p className="leading-6 font-medium text-ink-muted">{t.book.subtitle}</p>
            </div>
          </header>

          {/* Filter: radius/xl, 16px by 24px, Elevation/1. Unavailable until teachers have the
              details it filters by. */}
          <button
            type="button"
            aria-disabled="true"
            aria-expanded="false"
            className="flex items-center gap-2 rounded-button border border-line bg-surface px-6 py-4 text-start shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <SlidersIcon className="size-5 shrink-0 text-primary" />
            <span className="flex-1 leading-6 font-bold text-ink">{t.book.filter}</span>
            <ChevronDownIcon className="size-5 shrink-0 text-ink-muted" />
          </button>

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
            <section aria-labelledby="teachers-heading" className="flex flex-col gap-6">
              {/* Results header: the count (H6) and the order (Body Small). */}
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 id="teachers-heading" className="flex-1 leading-[22px] font-bold text-ink">
                  {plural(locale, family.teachers.length, t.book.showing)}
                </h2>
                {family.teachers.length > 1 && (
                  <p className="text-sm leading-[22px] font-medium text-ink-muted">
                    {t.book.sorted}
                  </p>
                )}
              </div>
              {family.teachers.length === 0 ? (
                <p className="leading-6 font-medium text-ink-muted">{t.book.noTeachers}</p>
              ) : (
                <ul className="grid gap-6 lg:grid-cols-2">
                  {soonestFirst(family.teachers, minutes, new Date()).map((teacher) => (
                    <TeacherCard
                      key={teacher.id}
                      t={t}
                      locale={locale}
                      teacher={teacher}
                      soonest={soonestFree(
                        teacher,
                        minutes,
                        zonedNow(new Date(), teacher.timeZone),
                      )}
                      onAbout={() =>
                        void navigate(location.pathname, { state: { teacher: teacher.id } })
                      }
                      onBook={() => openBook(teacher)}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      <ConfirmBookingDialog
        teacher={confirming?.teacher}
        slot={confirming?.slot}
        child={confirming && firstChild(confirming.teacher)}
        minutes={minutes}
        onBook={book}
        onClose={booked}
      />
      <PickTimeDialog
        teacher={picking}
        kids={picking ? childrenOf(picking) : []}
        firstChildId={chosenChild?.id}
        minutes={minutes}
        onBook={book}
        onClose={booked}
      />
    </>
  );
}
