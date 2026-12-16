import { EmptyState } from "@tibyan/ui";
import { useLoaderData } from "react-router";
import { CalendarIcon, ClockIcon } from "@/features/dashboard/dashboard-icons";
import { Avatar } from "@/features/dashboard/parent-frame";
import { TEACHER_CARD } from "@/features/dashboard/teacher-frame";
import { fill, lessonHours, shortDay } from "@/features/sessions/session-format";
import { upcomingDays } from "@/features/sessions/teacher-week";
import { type CalendarDay, daysBetween, zonedNow } from "@/features/sessions/weekly-time";
import {
  type PastLesson,
  type TeacherBooking,
  listBookings,
  listPastLessons,
} from "@/features/teacher/teacher-api";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { FAMILY_TIME_ZONE, SessionsHeader, SessionsLoadFailed } from "./sessions-states";

// Reserved sessions · Past (Figma "tibyan v2", Teacher section 3): the lessons the teacher already
// had in the last four weeks (GET /teacher/lessons/past), newest first, grouped by day. Each row
// is the child, the day and the hours. The design's status of each row (New reply, Note sent, No
// note yet), the After-session follow-up panel and the session's page after it are about notes to
// the parent, which have no API yet, so they wait. Upcoming keeps its count in the tab.

type Data = { past: ApiResult<PastLesson[]>; upcoming: ApiResult<TeacherBooking[]> };

export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [past, upcoming] = await Promise.all([
    listPastLessons(session.token),
    listBookings(session.token),
  ]);
  return { past, upcoming };
}

/** "2026-12-02" as a calendar day. */
function dayOf(date: string): CalendarDay {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return { year, month, day };
}

/** The lessons of each day, in the order the API sends them (newest first). */
function byDay(lessons: PastLesson[]) {
  const groups: { date: string; day: CalendarDay; lessons: PastLesson[] }[] = [];
  for (const lesson of lessons) {
    const last = groups.at(-1);
    if (last?.date === lesson.date) last.lessons.push(lesson);
    else groups.push({ date: lesson.date, day: dayOf(lesson.date), lessons: [lesson] });
  }
  return groups;
}

export function Component() {
  const { past, upcoming } = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;

  const timeZone = (upcoming.ok && upcoming.data[0]?.timeZone) || FAMILY_TIME_ZONE;
  const zoned = zonedNow(new Date(), timeZone);
  const count = upcoming.ok
    ? upcomingDays(upcoming.data, zoned).reduce((sum, day) => sum + day.lessons.length, 0)
    : undefined;
  const groups = past.ok ? byDay(past.data) : [];

  const dayTitle = (day: CalendarDay) => {
    const ago = daysBetween(day, zoned.today);
    const label = shortDay(locale, day);
    if (ago === 0) return fill(t.today, { day: label });
    if (ago === 1) return fill(t.yesterday, { day: label });
    return label;
  };

  return (
    <>
      <SessionsHeader timeZone={timeZone} count={count} tab="past" />

      {!past.ok && <SessionsLoadFailed />}
      {past.ok && groups.length === 0 && (
        <section className={`${TEACHER_CARD} min-h-[560px] items-center justify-center`}>
          <EmptyState
            icon={<CalendarIcon className="size-8" />}
            title={t.pastEmptyTitle}
            description={t.pastEmptyBody}
          />
        </section>
      )}
      {groups.length > 0 && (
        // The same column as Upcoming's list; the follow-up panel beside it waits for its API.
        <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_328px] xl:items-start">
          <div className="flex flex-col gap-6">
            {groups.map((group) => {
              const title = dayTitle(group.day);
              return (
                <section key={group.date} aria-label={title} className="flex flex-col gap-2">
                  {/* Group header: the day, then how many sessions it had. */}
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <h2 className="leading-[22px] font-bold text-ink">{title}</h2>
                    <p className="text-sm leading-[22px] font-medium text-ink-muted">
                      {plural(locale, group.lessons.length, t.count)}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {group.lessons.map((lesson) => (
                      <li key={`${lesson.bookingId}-${lesson.date}`}>
                        <PastRow lesson={lesson} day={group.day} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

/** TD/Session row · Past: the child, then the day and the hours. */
function PastRow({ lesson, day }: { lesson: PastLesson; day: CalendarDay }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const name = lesson.child?.name ?? "";
  return (
    <div className="flex min-h-16 items-center gap-4 rounded-card border border-line bg-surface px-4 py-3 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]">
      <Avatar name={name} size="row" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate leading-6 font-bold text-ink">
          <bdi>{name}</bdi>
        </span>
        <span className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
          <ClockIcon className="size-4 shrink-0" />
          {fill(t.rowTime, {
            day: shortDay(locale, day),
            time: lessonHours(locale, lesson.start, lesson.end),
          })}
        </span>
      </div>
    </div>
  );
}
