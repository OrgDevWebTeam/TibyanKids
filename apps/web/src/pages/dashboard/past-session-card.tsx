import { UsersIcon } from "@/features/dashboard/dashboard-icons";
import { type Locale } from "@/i18n/config";
import { type Dictionary } from "@/i18n/locale-data";
import { DateTile, TeacherInitials } from "@/features/sessions/session-card";
import { fill, formatTimeRange, isolate } from "@/features/sessions/session-format";
import { ClockIcon, UserIcon } from "@/features/sessions/session-icons";
import { type PastSession } from "@/features/sessions/sessions-api";
import { SubjectTag } from "@/features/sessions/teacher-profile";
import { toClock, zonedNow } from "@/features/sessions/weekly-time";

type Props = {
  t: Dictionary["sessions"];
  locale: Locale;
  session: PastSession;
  timeZone: string;
  childName: string;
};

/**
 * PD/Session card, Past: the date tile, the subject, the session, its teacher, its hours and its
 * child, 16px padding, radius/xl, border/subtle. The teacher's note, the recording and the parent's
 * reply under them wait for their API, and a weekly lesson has no subject yet.
 */
export function PastSessionCard({ t, locale, session, timeZone, childName }: Props) {
  const start = zonedNow(new Date(session.startsAt), timeZone);
  const end = zonedNow(new Date(session.endsAt), timeZone);
  const teacher = session.teacherName ?? t.teacherFallback;
  const group = session.kind === "group";
  const Audience = group ? UsersIcon : UserIcon;
  return (
    <li className="flex gap-4 rounded-button border border-line bg-surface p-4">
      <DateTile locale={locale} day={start.today} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        {session.subject && <SubjectTag subject={session.subject} />}
        <h3 className="leading-[22px] font-bold text-ink">
          <bdi>{session.title ?? t.past.untitled}</bdi>
        </h3>
        <div className="flex max-w-full flex-col">
          <div className="flex items-center gap-2 py-1">
            <TeacherInitials name={teacher} size="small" />
            <bdi className="truncate text-sm leading-5 font-bold text-ink">{teacher}</bdi>
          </div>
          <p className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
            <ClockIcon className="size-4 shrink-0" />
            {formatTimeRange(locale, toClock(start.minute), toClock(end.minute))}
          </p>
        </div>
        <p className="flex items-center gap-2 text-sm leading-[22px] font-medium text-ink-muted">
          <Audience className="size-4 shrink-0" />
          {fill(group ? t.past.joined : t.forChild, { child: isolate(childName) })}
        </p>
      </div>
    </li>
  );
}
