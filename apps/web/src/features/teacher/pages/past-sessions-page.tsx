import { EmptyState } from "@tibyan/ui";
import { Link, useLoaderData } from "react-router";
import {
  CalendarIcon,
  CheckIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  ClockIcon,
  MessageCircleIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, lessonHours, shortDay } from "@/shared/utils/session-format";
import { upcomingDays } from "@/features/teacher/utils/teacher-week";
import { type CalendarDay, daysBetween, isoDay, zonedNow } from "@/shared/utils/weekly-time";
import {
  type PastGroupSession,
  type TeacherGroupSession,
  listGroupSessions,
  listPastGroupSessions,
} from "@/features/teacher/api/group-api";
import { type PastLesson, listPastLessons } from "@/features/teacher/api/past-lessons-api";
import { type TeacherBooking, listBookings } from "@/features/teacher/api/bookings-api";
import { teacherZone } from "@/features/teacher/utils/teacher-zone";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  RecordingsNeeded,
  groupTimes,
  groupWhen,
} from "@/features/teacher/components/group-sessions";
import { SessionsHeader, SessionsLoadFailed } from "@/features/teacher/components/sessions-states";

// Reserved sessions · Past (Figma "tibyan v2", Teacher section 3): the lessons the teacher already
// had in the last four weeks (GET /teacher/lessons/past), newest first, grouped by day. Each row
// is the child, the day and the hours, and where the note to the parent stands (New reply, Note
// sent, No note yet); it opens the session. On desktop the After-session follow-up panel counts
// them. Upcoming keeps its count in the tab. Group sessions are listed with the lessons, and say
// whether their recording is uploaded.

type Data = {
  past: ApiResult<PastLesson[]>;
  pastGroups: ApiResult<PastGroupSession[]>;
  upcoming: ApiResult<TeacherBooking[]>;
  groups: ApiResult<TeacherGroupSession[]>;
};

/** Reads the sessions that are over. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [past, pastGroups, upcoming, groups] = await Promise.all([
    listPastLessons(session.token),
    listPastGroupSessions(session.token),
    listBookings(session.token),
    listGroupSessions(session.token),
  ]);
  return { past, pastGroups, upcoming, groups };
}

/** "2026-12-02" as a calendar day. */
function dayOf(date: string): CalendarDay {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return { year, month, day };
}

/** A row of the list: a one-to-one lesson, or a group session. */
type Row = { date: string; start: string } & ({ lesson: PastLesson } | { group: PastGroupSession });

/** The lessons and the group sessions of each day, newest first. */
function byDay(lessons: PastLesson[], groupSessions: PastGroupSession[], timeZone: string) {
  const rows: Row[] = [
    ...lessons.map((lesson) => ({ date: lesson.day ?? lesson.date, start: lesson.start, lesson })),
    ...groupSessions.map((group) => {
      const { day, start } = groupTimes(group, timeZone);
      return { date: isoDay(day), start, group };
    }),
  ].sort((a, b) => `${b.date} ${b.start}`.localeCompare(`${a.date} ${a.start}`));
  const days: { date: string; day: CalendarDay; rows: Row[] }[] = [];
  for (const row of rows) {
    const last = days.at(-1);
    if (last?.date === row.date) last.rows.push(row);
    else days.push({ date: row.date, day: dayOf(row.date), rows: [row] });
  }
  return days;
}

/** The sessions the teacher gave. */
export function Component() {
  const { past, pastGroups, upcoming, groups: planned } = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;

  const timeZone = (upcoming.ok && upcoming.data[0]?.timeZone) || teacherZone();
  const zoned = zonedNow(new Date(), timeZone);
  const count =
    upcoming.ok && planned.ok
      ? upcomingDays(
          upcoming.data.filter((item) => item.approval !== "pending"),
          zoned,
        ).reduce((sum, day) => sum + day.lessons.length, planned.data.length)
      : undefined;
  const allRead = past.ok && pastGroups.ok;
  const groups = byDay(past.ok ? past.data : [], pastGroups.ok ? pastGroups.data : [], timeZone);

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

      {!allRead && <SessionsLoadFailed />}
      {pastGroups.ok && <RecordingsNeeded sessions={pastGroups.data} timeZone={timeZone} />}
      {allRead && groups.length === 0 && (
        <section className={`${TEACHER_CARD} min-h-[560px] items-center justify-center`}>
          <EmptyState
            icon={<CalendarIcon className="size-8" />}
            title={t.pastEmptyTitle}
            description={t.pastEmptyBody}
          />
        </section>
      )}
      {groups.length > 0 && (
        // The same column as Upcoming's list, with the follow-up panel beside it on desktop.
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
                      {plural(locale, group.rows.length, t.count)}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {group.rows.map((row) =>
                      "group" in row ? (
                        <li key={row.group.id}>
                          <PastGroupRow session={row.group} timeZone={timeZone} />
                        </li>
                      ) : (
                        <li key={`${row.lesson.bookingId}-${row.lesson.date}`}>
                          <PastRow lesson={row.lesson} day={group.day} />
                        </li>
                      ),
                    )}
                  </ul>
                </section>
              );
            })}
          </div>
          {past.ok && <FollowUp lessons={past.data} />}
        </div>
      )}
    </>
  );
}

type Follow = "reply" | "draft" | "sent" | "none";

/** Where the session stands: replied, not submitted, sent, or no note yet. */
function followOf({ newReply, note, recording }: PastLesson): Follow {
  if (newReply) return "reply";
  if (note?.submitted === false || recording?.submitted === false) return "draft";
  return note ? "sent" : "none";
}

const CHIP =
  "items-center gap-1.5 self-start rounded-full px-2.5 py-0.5 text-xs leading-5 font-bold whitespace-nowrap";

/** Under the hours on the phone, at the end of the row from the tablet up (`place`). */
function FollowChip({ follow, place }: { follow: Follow; place: string }) {
  const t = useI18n().dict.teacher.sessions;
  const chip = `${CHIP} ${place}`;
  if (follow === "reply") {
    return (
      <span className={`${chip} bg-danger-tint text-danger`}>
        <span aria-hidden="true" className="size-2 rounded-full bg-danger" />
        {t.newReply}
      </span>
    );
  }
  if (follow === "draft") {
    return <span className={`${chip} bg-warning-tint text-warning`}>{t.submit.draft}</span>;
  }
  if (follow === "sent") {
    return (
      <span className={`${chip} bg-success-tint text-success`}>
        <CheckIcon className="size-4" />
        {t.noteSent}
      </span>
    );
  }
  return <span className={`${chip} bg-surface-muted text-ink-muted`}>{t.noNote}</span>;
}

/** Side panel · After-session follow-up (desktop only): how many sessions are in each state. */
function FollowUp({ lessons }: { lessons: PastLesson[] }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const count = (follow: Follow) => lessons.filter((lesson) => followOf(lesson) === follow).length;
  const rows = [
    { follow: "reply", label: t.followReplies, icon: <MessageCircleIcon className="size-5" /> },
    { follow: "draft", label: t.submit.follow, icon: <ClockIcon className="size-5" /> },
    { follow: "none", label: t.followNoNote, icon: <ClockIcon className="size-5" /> },
    { follow: "sent", label: t.followSent, icon: <CircleCheckIcon className="size-5" /> },
  ] as const;
  return (
    <section aria-labelledby="follow-up" className={`${TEACHER_CARD} hidden xl:flex`}>
      <h2 id="follow-up" className="leading-6 font-bold text-ink">
        {t.followUp}
      </h2>
      <dl className="flex flex-col gap-3">
        {rows.map((row) => (
          <div key={row.follow} className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary"
            >
              {row.icon}
            </span>
            <div className="flex min-w-0 flex-col">
              <dt className="text-sm leading-6 font-medium text-ink-muted">{row.label}</dt>
              <dd className="leading-6 font-bold text-ink">
                {plural(locale, count(row.follow), t.count)}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}

const ROW = `flex min-h-16 items-center gap-4 rounded-card border border-line bg-surface px-4 py-3 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] hover:bg-surface-muted ${FOCUS_RING}`;

/** A group session: its title, the day and the hours, and whether its recording is uploaded. */
function PastGroupRow({ session, timeZone }: { session: PastGroupSession; timeZone: string }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const chip = (place: string) =>
    session.needsRecording ? (
      <span className={`${CHIP} ${place} bg-warning-tint text-warning`}>{t.group.needsChip}</span>
    ) : session.recording ? (
      <span className={`${CHIP} ${place} bg-success-tint text-success`}>
        <CheckIcon className="size-4" />
        {t.group.uploadedChip}
      </span>
    ) : null;
  return (
    <Link
      to={`/${locale}/teacher/sessions/group`}
      state={{ groupSessionId: session.id }}
      className={ROW}
    >
      <span
        aria-hidden="true"
        className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary"
      >
        <UsersIcon className="size-6" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate leading-6 font-bold text-ink">
          <bdi>{session.title}</bdi>
        </span>
        <span className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
          <ClockIcon className="size-4 shrink-0" />
          {groupWhen(locale, t.rowTime, session, timeZone)}
        </span>
        {chip("mt-1 inline-flex sm:hidden")}
      </div>
      {chip("hidden sm:inline-flex")}
      <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
    </Link>
  );
}

/** TD/Session row · Past: the child, the day and the hours, and the note's state. */
function PastRow({ lesson, day }: { lesson: PastLesson; day: CalendarDay }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const name = lesson.child?.name ?? "";
  return (
    <Link
      to={`/${locale}/teacher/sessions/details`}
      state={{ bookingId: lesson.bookingId, date: lesson.date }}
      className={ROW}
    >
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
        <FollowChip follow={followOf(lesson)} place="mt-1 inline-flex sm:hidden" />
      </div>
      <FollowChip follow={followOf(lesson)} place="hidden sm:inline-flex" />
      <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
    </Link>
  );
}
