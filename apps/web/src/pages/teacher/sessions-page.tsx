import { buttonClasses, EmptyState } from "@tibyan/ui";
import { Link, useLoaderData } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { CalendarIcon, ChevronForwardIcon } from "@/features/dashboard/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/features/dashboard/parent-frame";
import { daysBetween, zonedNow } from "@/features/sessions/weekly-time";
import { type TeacherBooking, listBookings } from "@/features/teacher/teacher-api";
import { fill, lessonHours, longDay, shortDay, zoneName } from "@/features/sessions/session-format";
import { TEACHER_CARD, TabLink, TeacherPageHeader } from "@/features/dashboard/teacher-frame";
import { type Occurrence, upcomingDays } from "@/features/sessions/teacher-week";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// Reserved sessions (Figma "Teacher Dashboard", section 3: Upcoming, Empty). The weekly lessons
// parents booked, each on the next day it falls on, grouped by day, with the next one beside the
// list. Past sessions need their own API (what happened in each lesson), so that tab waits.

export async function loader(): Promise<ApiResult<TeacherBooking[]>> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return listBookings(session.token);
}

/** The family time zone: every lesson has the same one. */
const FAMILY_TIME_ZONE = "Asia/Amman";

export function Component() {
  const result = useLoaderData<ApiResult<TeacherBooking[]>>();
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;

  const now = new Date();
  const timeZone = (result.ok && result.data[0]?.timeZone) || FAMILY_TIME_ZONE;
  const zoned = zonedNow(now, timeZone);
  const days = result.ok ? upcomingDays(result.data, zoned) : [];
  const total = days.reduce((sum, day) => sum + day.lessons.length, 0);
  const zone = zoneName(locale, dict.teacher.zone, timeZone, now);
  const next = days[0]?.lessons[0];

  const dayTitle = ({ day }: { day: Occurrence["day"] }) => {
    const ahead = daysBetween(zoned.today, day);
    const label = shortDay(locale, day);
    if (ahead === 0) return fill(t.today, { day: label });
    if (ahead === 1) return fill(t.tomorrow, { day: label });
    return label;
  };

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={fill(t.subtitle, { zone })} />

      <nav aria-label={t.tabsLabel} className="border-b border-line">
        <ul className="-mb-px flex gap-2 overflow-x-auto">
          <li>
            <TabLink current>{fill(t.upcoming, { count: String(total) })}</TabLink>
          </li>
          <li>
            <TabLink current={false}>{t.past}</TabLink>
          </li>
        </ul>
      </nav>

      {!result.ok && <LoadFailed />}
      {result.ok && total === 0 && (
        <section className={`${TEACHER_CARD} min-h-[560px] items-center justify-center`}>
          <EmptyState
            icon={<CalendarIcon className="size-8" />}
            title={t.emptyTitle}
            description={t.emptyBody}
            action={
              <Link to={`/${locale}/teacher/availability`} className={buttonClasses("primary")}>
                {t.emptyAction}
              </Link>
            }
          />
        </section>
      )}
      {result.ok && next && (
        <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          <div className="flex flex-col gap-6">
            {days.map((group) => {
              const title = dayTitle(group);
              return (
                <section
                  key={`${group.day.year}-${group.day.month}-${group.day.day}`}
                  aria-label={title}
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center gap-3">
                    <h2 className="flex-1 leading-6 font-bold text-ink">{title}</h2>
                    <p className="text-sm leading-[22px] font-medium text-ink-muted">
                      {plural(locale, group.lessons.length, t.count)}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-3">
                    {group.lessons.map((lesson) => (
                      <li key={lesson.booking.id}>
                        <SessionRow lesson={lesson} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          <NextSession lesson={next} today={daysBetween(zoned.today, next.day) === 0} zone={zone} />
        </div>
      )}
    </>
  );
}

/** A lesson in the list: the child, the day and hours, and its kind. It opens the session. */
function SessionRow({ lesson: { booking, day } }: { lesson: Occurrence<TeacherBooking> }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const name = booking.child?.name ?? "";
  return (
    <Link
      to={`/${locale}/teacher/sessions/details`}
      state={{ bookingId: booking.id }}
      className={`flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] hover:bg-surface-muted ${FOCUS_RING}`}
    >
      <Avatar name={name} size="sidebar" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate leading-6 font-bold text-ink">
          <bdi>{name}</bdi>
        </span>
        <span className="text-sm leading-[22px] font-medium text-ink-muted">
          {fill(t.rowTime, {
            day: shortDay(locale, day),
            time: lessonHours(locale, booking.start, booking.end),
          })}
        </span>
      </div>
      <span className="rounded-full bg-secondary px-3 py-0.5 text-sm leading-[22px] font-bold text-on-secondary">
        {t.oneToOne}
      </span>
      <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
    </Link>
  );
}

/** The next session, beside the list: the child, its date and hours, and View session. */
function NextSession({
  lesson: { booking, day },
  today,
  zone,
}: {
  lesson: Occurrence<TeacherBooking>;
  today: boolean;
  zone: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const name = booking.child?.name ?? "";
  const date = longDay(locale, day);
  return (
    <section aria-labelledby="next-session" className={TEACHER_CARD}>
      <h2 id="next-session" className="leading-6 font-bold text-ink">
        {t.next}
      </h2>
      <div className="flex items-center gap-3">
        <Avatar name={name} size="sidebar" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate leading-6 font-bold text-ink">
            <bdi>{name}</bdi>
          </span>
          <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.kind}</span>
        </div>
      </div>
      <dl className="flex flex-col gap-3 border-t border-line pt-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm leading-[22px] font-medium text-ink-muted">{t.date}</dt>
          <dd className="leading-6 font-bold text-ink">
            {today ? fill(t.todayDate, { date }) : date}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm leading-[22px] font-medium text-ink-muted">{t.hour}</dt>
          <dd className="leading-6 font-bold text-ink">
            {fill(t.hourValue, { time: lessonHours(locale, booking.start, booking.end), zone })}
          </dd>
        </div>
      </dl>
      <Link
        to={`/${locale}/teacher/sessions/details`}
        state={{ bookingId: booking.id }}
        className={buttonClasses("primary", "md", true)}
      >
        {t.view}
      </Link>
    </section>
  );
}
