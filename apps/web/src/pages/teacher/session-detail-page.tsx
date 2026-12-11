import { type ReactNode } from "react";
import { AlertBanner } from "@tibyan/ui";
import { Link, useLoaderData, useLocation } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import {
  ArrowBackIcon,
  CalendarIcon,
  ClockIcon,
  MicIcon,
  PencilIcon,
} from "@/features/dashboard/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/features/dashboard/parent-frame";
import { daysBetween, nextLessonDay, zonedNow } from "@/features/sessions/weekly-time";
import { type TeacherBooking, listBookings } from "@/features/teacher/teacher-api";
import { fill, lessonHours, longDay, zoneName } from "@/features/sessions/session-format";
import { TEACHER_CARD } from "@/features/dashboard/teacher-frame";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// Session details, Upcoming (Figma "Teacher Dashboard", section 3). One weekly lesson on the next
// day it falls on, and what is left to do after it. The note to the parent and the recording
// upload come after the session (sections 4 and 8), with their APIs.

export async function loader(): Promise<ApiResult<TeacherBooking[]>> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return listBookings(session.token);
}

export function Component() {
  const result = useLoaderData<ApiResult<TeacherBooking[]>>();
  // The session chosen in the list, kept in the history entry (`location.state`).
  const bookingId = (useLocation().state as { bookingId?: string } | null)?.bookingId;
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const booking = result.ok ? result.data.find((item) => item.id === bookingId) : undefined;

  const back = (
    <Link
      to={`/${locale}/teacher/sessions`}
      className={`inline-flex items-center gap-2 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
    >
      <ArrowBackIcon className="size-5 shrink-0 rtl:-scale-x-100" />
      {t.back}
    </Link>
  );

  if (!result.ok || !booking) {
    return (
      <>
        <PageTitle title={t.detailTitle} />
        {back}
        {result.ok ? <AlertBanner tone="info">{t.gone}</AlertBanner> : <LoadFailed />}
      </>
    );
  }

  const now = new Date();
  const zoned = zonedNow(now, booking.timeZone);
  const day = nextLessonDay(booking, zoned);
  const date = longDay(locale, day);
  const name = booking.child?.name ?? "";
  const zone = zoneName(locale, dict.teacher.zone, booking.timeZone, now);

  return (
    <>
      <PageTitle title={t.detailTitle} />
      <div className="flex flex-col gap-2">
        {back}
        <h1 className="text-[2rem] leading-12 font-bold text-ink">{t.detailTitle}</h1>
      </div>

      <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_328px] xl:items-start">
        <section aria-labelledby="session-child" className={TEACHER_CARD}>
          <div className="flex items-center gap-3">
            <Avatar name={name} size="sidebar" />
            <div className="flex min-w-0 flex-col">
              <bdi
                id="session-child"
                className="max-w-full self-start truncate text-xl leading-7 font-bold text-ink"
              >
                {name}
              </bdi>
              <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.kind}</span>
            </div>
          </div>
          <dl className="flex flex-col gap-4 border-t border-line pt-4">
            <Detail icon={<CalendarIcon className="size-5" />} label={t.date}>
              {daysBetween(zoned.today, day) === 0 ? fill(t.todayDate, { date }) : date}
            </Detail>
            <Detail icon={<ClockIcon className="size-5" />} label={t.hour}>
              {fill(t.hourValue, { time: lessonHours(locale, booking.start, booking.end), zone })}
            </Detail>
          </dl>
        </section>

        {/* Side panel · Session summary: the status, then what is left after the session. */}
        <section aria-labelledby="session-summary" className={TEACHER_CARD}>
          <div className="flex items-center gap-3">
            <h2 id="session-summary" className="flex-1 leading-6 font-bold text-ink">
              {t.summary}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex-1 text-sm leading-[22px] font-medium text-ink-muted">
              {t.status}
            </span>
            <span className="rounded-full bg-secondary px-3 py-0.5 text-sm leading-[22px] font-bold text-on-secondary">
              {t.upcomingTag}
            </span>
          </div>
          <dl className="flex flex-col gap-3">
            <Detail icon={<PencilIcon className="size-5" />} label={t.noteToParent}>
              {t.afterSession}
            </Detail>
            <Detail icon={<MicIcon className="size-5" />} label={t.recording}>
              {t.afterSession}
            </Detail>
          </dl>
          <p className="text-sm leading-6 font-medium text-ink-muted">{t.afterHelp}</p>
        </section>
      </div>
    </>
  );
}

function Detail({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col">
        <dt className="text-sm leading-6 font-medium text-ink-muted">{label}</dt>
        <dd className="leading-6 font-bold text-ink">{children}</dd>
      </div>
    </div>
  );
}
