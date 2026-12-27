import { useCallback, useState } from "react";
import { Button, buttonClasses, EmptyState } from "@tibyan/ui";
import { Link, useLoaderData } from "react-router";
import {
  CalendarIcon,
  ChevronForwardIcon,
  ClockIcon,
  PlusIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { daysBetween, zonedNow } from "@/shared/utils/weekly-time";
import { type TeacherBooking, listBookings } from "@/features/teacher/api/bookings-api";
import {
  fill,
  isolate,
  lessonHours,
  longDay,
  shortDay,
  zoneName,
} from "@/shared/utils/session-format";
import { SuccessToast, TEACHER_CARD } from "@/shared/components/teacher-frame";
import {
  type PastGroupSession,
  type TeacherGroupSession,
  listGroupSessions,
  listPastGroupSessions,
} from "@/features/teacher/api/group-api";
import { teacherZone } from "@/features/teacher/utils/teacher-zone";
import { joinLesson } from "@/features/teacher/api/lesson-api";
import { SessionsHeader, SessionsLoadFailed } from "@/features/teacher/components/sessions-states";
import { type Occurrence, upcomingDays } from "@/features/teacher/utils/teacher-week";
import { plural } from "@/shared/i18n/format";
import { CreateGroupDialog } from "@/features/teacher/components/group-session-dialogs";
import {
  GroupSessionsSection,
  RecordingsNeeded,
} from "@/features/teacher/components/group-sessions";
import { JoinBlock, lessonState } from "@/features/teacher/components/session-parts";
import { RequestsSection } from "@/features/teacher/components/session-requests";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";

// Reserved sessions (Figma "tibyan v2", Teacher section 3: Upcoming, Empty; section 5: Error). First
// the parents' requests waiting for an answer (session-requests.tsx), then the weekly lessons the
// teacher accepted, each on the next day it falls on, grouped by day, with the next one beside the
// list. Past is its own page (past-sessions-page.tsx). Group sessions are not in the design: the
// teacher creates one from the header, they come before the weekly lessons, and those that are over
// stay on top until their recording is uploaded (group-sessions.tsx).

export type Data = {
  bookings: ApiResult<TeacherBooking[]>;
  groups: ApiResult<TeacherGroupSession[]>;
  pastGroups: ApiResult<PastGroupSession[]>;
};

/** Reads the teacher's sessions. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [bookings, groups, pastGroups] = await Promise.all([
    listBookings(session.token),
    listGroupSessions(session.token),
    listPastGroupSessions(session.token),
  ]);
  return { bookings, groups, pastGroups };
}

/** The teacher's sessions and groups. */
export function Component() {
  const { bookings: result, groups, pastGroups } = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string>();
  const closeToast = useCallback(() => setCreated(undefined), []);

  const now = new Date();
  const timeZone = (result.ok && result.data[0]?.timeZone) || teacherZone();
  const zoned = zonedNow(now, timeZone);
  const accepted = result.ok ? result.data.filter((item) => item.approval !== "pending") : [];
  const pending = result.ok ? result.data.filter((item) => item.approval === "pending") : [];
  const days = upcomingDays(accepted, zoned);
  const requests = upcomingDays(pending, zoned).flatMap((day) => day.lessons);
  const total = days.reduce((sum, day) => sum + day.lessons.length, 0);
  const zone = zoneName(locale, dict.teacher.zone, timeZone, now);
  const next = days[0]?.lessons[0];
  const planned = groups.ok ? groups.data : [];
  const allRead = result.ok && groups.ok;

  const dayTitle = ({ day }: { day: Occurrence["day"] }) => {
    const ahead = daysBetween(zoned.today, day);
    const label = shortDay(locale, day);
    if (ahead === 0) return fill(t.today, { day: label });
    if (ahead === 1) return fill(t.tomorrow, { day: label });
    return label;
  };

  return (
    <>
      <SessionsHeader timeZone={timeZone} count={allRead ? total + planned.length : undefined}>
        <Button onClick={() => setCreating(true)} className="self-start lg:self-center">
          <PlusIcon className="size-5" />
          {t.group.create}
        </Button>
      </SessionsHeader>
      <CreateGroupDialog
        open={creating}
        timeZone={timeZone}
        onClose={() => setCreating(false)}
        onCreated={setCreated}
      />
      {created && (
        <SuccessToast
          title={t.group.created}
          body={fill(t.group.createdBody, { title: isolate(created) })}
          closeLabel={dict.sessions.past.close}
          onClose={closeToast}
        />
      )}

      {!(allRead && pastGroups.ok) && <SessionsLoadFailed />}
      {pastGroups.ok && <RecordingsNeeded sessions={pastGroups.data} timeZone={timeZone} />}
      {requests.length > 0 && <RequestsSection requests={requests} />}
      {planned.length > 0 && <GroupSessionsSection sessions={planned} timeZone={timeZone} />}
      {allRead && total === 0 && requests.length === 0 && planned.length === 0 && (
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
        <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_328px] xl:items-start">
          <div className="flex flex-col gap-6">
            {days.map((group) => {
              const title = dayTitle(group);
              return (
                <section
                  key={`${group.day.year}-${group.day.month}-${group.day.day}`}
                  aria-label={title}
                  className="flex flex-col gap-2"
                >
                  {/* Group header: the day, then how many sessions it has. */}
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <h2 className="leading-[22px] font-bold text-ink">{title}</h2>
                    <p className="text-sm leading-[22px] font-medium text-ink-muted">
                      {plural(locale, group.lessons.length, t.count)}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2">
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
          {/* Next session: first on the phone and tablet, beside the list on desktop. */}
          <NextSession lesson={next} today={daysBetween(zoned.today, next.day) === 0} zone={zone} />
        </div>
      )}
    </>
  );
}

const KIND_CHIP =
  "self-start rounded-full bg-surface-muted px-2.5 py-0.5 text-xs leading-5 font-bold whitespace-nowrap text-ink-muted sm:self-center";

/** A lesson in the list: the child, the day and hours, and its kind. It opens the session. */
function SessionRow({ lesson: { booking, day } }: { lesson: Occurrence<TeacherBooking> }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const name = booking.child?.name ?? "";
  return (
    <Link
      to={`/${locale}/teacher/sessions/details`}
      state={{ bookingId: booking.id }}
      className={`flex min-h-16 items-center gap-4 rounded-card border border-line bg-surface px-4 py-3 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] hover:bg-surface-muted ${FOCUS_RING}`}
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
            time: lessonHours(locale, booking.start, booking.end),
          })}
        </span>
        {/* Under the hours on the phone, at the end of the row from the tablet up. */}
        <span className={`${KIND_CHIP} mt-1 sm:hidden`}>{t.oneToOne}</span>
      </div>
      <span className={`${KIND_CHIP} hidden sm:inline`}>{t.oneToOne}</span>
      <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
    </Link>
  );
}

const NEXT_PANEL =
  "order-first xl:order-none flex flex-col gap-5 rounded-card border border-line bg-surface p-4 lg:p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

/** The next session: the child, its date and hours, and Join (pressable once it starts). */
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
    // Side panel · Sessions: 328px, 24px inside, 20px between blocks.
    <section aria-labelledby="next-session" className={NEXT_PANEL}>
      <h2 id="next-session" className="leading-6 font-bold text-ink">
        {t.next}
      </h2>
      <div className="flex items-center gap-3">
        <Avatar name={name} size="row" />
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
      {booking.nextLesson && (
        <JoinBlock
          join={(token) => joinLesson(token, booking.id)}
          start={booking.start}
          state={lessonState(booking.nextLesson.startsAt, booking.nextLesson.endsAt)}
        />
      )}
    </section>
  );
}
