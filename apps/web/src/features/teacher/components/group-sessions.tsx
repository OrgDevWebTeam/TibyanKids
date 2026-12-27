import { useState } from "react";
import { AlertBanner, buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { ClockIcon, UsersIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, lessonHours, nameList, shortDay } from "@/shared/utils/session-format";
import { SubjectTag } from "@/shared/components/subject-tag";
import { toClock, zonedNow } from "@/shared/utils/weekly-time";
import {
  type PastGroupSession,
  type TeacherGroupSession,
  joinGroupSession,
} from "@/features/teacher/api/group-api";
import { type Locale } from "@/shared/i18n/config";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CancelButton } from "./cancel-button";
import { CancelGroupDialog, GroupLinkDialog } from "./group-session-dialogs";
import { JoinBlock, lessonState } from "./session-parts";

// Reserved sessions · the teacher's group sessions (not in the design): those planned, each with
// Join, its link and Cancel; and those that are over and still need their recording.

/** A session's day and hours in the time zone: `start` and `end` are "HH:MM". */
export function groupTimes(session: TeacherGroupSession, timeZone: string) {
  const start = zonedNow(new Date(session.startsAt), timeZone);
  const end = zonedNow(new Date(session.endsAt), timeZone);
  return { day: start.today, start: toClock(start.minute), end: toClock(end.minute) };
}

/** "Sat 5 Dec · 4:00 – 4:45 PM" */
export function groupWhen(
  locale: Locale,
  template: string,
  session: TeacherGroupSession,
  timeZone: string,
) {
  const { day, start, end } = groupTimes(session, timeZone);
  return fill(template, { day: shortDay(locale, day), time: lessonHours(locale, start, end) });
}

/** The sessions that are over and need their recording: shown until each one is uploaded. */
export function RecordingsNeeded({
  sessions,
  timeZone,
}: {
  sessions: PastGroupSession[];
  timeZone: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const waiting = sessions.filter((session) => session.needsRecording);
  if (waiting.length === 0) return null;
  return (
    <AlertBanner tone="warning" title={plural(locale, waiting.length, t.group.needed)}>
      <p className="leading-6 font-medium">{t.group.neededBody}</p>
      <ul className="mt-3 flex flex-col gap-3">
        {waiting.map((session) => (
          <li key={session.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex min-w-0 flex-1 flex-col">
              <span id={`needs-${session.id}`} className="truncate leading-6 font-bold">
                <bdi>{session.title}</bdi>
              </span>
              <span className="text-sm leading-[22px] font-medium">
                {groupWhen(locale, t.rowTime, session, timeZone)}
              </span>
            </div>
            <Link
              to={`/${locale}/teacher/sessions/group`}
              state={{ groupSessionId: session.id }}
              aria-describedby={`needs-${session.id}`}
              className={`${buttonClasses("primary")} self-start`}
            >
              {t.group.uploadRecording}
            </Link>
          </li>
        ))}
      </ul>
    </AlertBanner>
  );
}

/** Upcoming group sessions, soonest first. */
export function GroupSessionsSection({
  sessions,
  timeZone,
}: {
  sessions: TeacherGroupSession[];
  timeZone: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.group;
  const [linking, setLinking] = useState<TeacherGroupSession>();
  const [cancelling, setCancelling] = useState<TeacherGroupSession>();
  return (
    <section aria-labelledby="group-sessions" className={TEACHER_CARD}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 id="group-sessions" className="leading-6 font-bold text-ink">
          {t.title}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted">
          {plural(locale, sessions.length, dict.teacher.sessions.count)}
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {sessions.map((session) => (
          <GroupCard
            key={session.id}
            session={session}
            timeZone={timeZone}
            onLink={() => setLinking(session)}
            onCancel={() => setCancelling(session)}
          />
        ))}
      </ul>
      <GroupLinkDialog session={linking} onClose={() => setLinking(undefined)} />
      <CancelGroupDialog session={cancelling} onClose={() => setCancelling(undefined)} />
    </section>
  );
}

// A session can have 100 children: more names than this are folded
const NAMES_SHOWN = 8;

/** The children's names, or how many they are. */
function Names({ names }: { names: string[] }) {
  const { dict, locale } = useI18n();
  const look = "text-sm leading-[22px] font-medium text-ink-muted";
  if (names.length === 0) return null;
  const list = <p className={look}>{nameList(locale, names)}</p>;
  if (names.length <= NAMES_SHOWN) return list;
  return (
    <details className={look}>
      <summary className={`cursor-pointer rounded-control font-bold text-link ${FOCUS_RING}`}>
        {dict.teacher.sessions.group.showNames}
      </summary>
      {list}
    </details>
  );
}

/** One group session. */
function GroupCard({
  session,
  timeZone,
  onLink,
  onCancel,
}: {
  session: TeacherGroupSession;
  timeZone: string;
  onLink: () => void;
  onCancel: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const groups = dict.sessions.group;
  const state = lessonState(session.startsAt, session.endsAt);
  const titleId = `group-${session.id}`;
  return (
    <li className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <div className="flex flex-wrap gap-2">
          <SubjectTag subject={session.subject} />
          <span className="inline-flex rounded-lg bg-info-tint px-2 py-1 text-sm leading-5 font-medium text-info">
            {session.ageBand ? groups.ages[session.ageBand] : groups.allAges}
          </span>
        </div>
        <h3 id={titleId} className="leading-6 font-bold text-ink">
          <bdi>{session.title}</bdi>
        </h3>
        <p className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
          <ClockIcon className="size-4 shrink-0" />
          {groupWhen(locale, t.rowTime, session, timeZone)}
        </p>
        <p className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
          <UsersIcon className="size-4 shrink-0" />
          {fill(t.group.taken, {
            taken: String(session.seats - session.seatsLeft),
            seats: String(session.seats),
          })}
        </p>
        <Names names={session.children.map((child) => child.name)} />
        {session.meetingUrl && (
          <span dir="ltr" className="text-sm leading-[22px] font-medium break-all text-ink-muted">
            {session.meetingUrl.replace("https://", "")}
          </span>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-2 lg:w-[260px]">
        <JoinBlock
          join={(token) => joinGroupSession(token, session.id)}
          start={groupTimes(session, timeZone).start}
          state={state}
          noLink={t.group.noLink}
        />
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            aria-describedby={titleId}
            onClick={onLink}
            className={`inline-flex h-10 items-center rounded-button px-3 leading-5 font-bold text-link hover:bg-surface-muted ${FOCUS_RING}`}
          >
            {session.meetingUrl ? t.group.changeLink : t.group.addLink}
          </button>
          {state === "upcoming" && (
            <CancelButton
              startsAt={session.startsAt}
              label={t.group.cancel}
              describedBy={titleId}
              onClick={onCancel}
            />
          )}
        </div>
      </div>
    </li>
  );
}
