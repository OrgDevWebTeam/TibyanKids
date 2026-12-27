import { useEffect, useRef } from "react";
import { MessageCircleIcon, UsersIcon } from "@/shared/components/dashboard-icons";
import { type Locale } from "@/shared/i18n/config";
import { type Dictionary } from "@/shared/i18n/locale-data";
import { DateTile, TeacherInitials } from "@/shared/components/session-card";
import { fill, formatTimeRange, happenedAt, isolate } from "@/shared/utils/session-format";
import { ClockIcon, UserIcon } from "@/shared/components/session-icons";
import { type PastSession, SESSION_NOTE_MAX_LENGTH } from "@/shared/api/past-sessions-api";
import { SubjectTag } from "@/shared/components/subject-tag";
import { toClock, zonedNow } from "@/shared/utils/weekly-time";
import { ReplyForm, SentReply } from "./message-composer";
import { WatchRecording } from "./watch-recording";

type Props = {
  t: Dictionary["sessions"];
  locale: Locale;
  session: PastSession;
  timeZone: string;
  childName: string;
  /** Sends the parent's reply to the note; whether it went. */
  onReply: (text: string) => Promise<boolean>;
  /** Teacher notes led here: the card comes into view, on its reply box with "reply". */
  opened?: "read" | "reply";
};

/**
 * PD/Session card, Past: the date tile, the subject, the session, its teacher, its hours and its
 * child, 16px padding, 12px gap, radius/xl, border/subtle. Under them, once the teacher wrote one,
 * their note (bg/sunken) and the parent's one reply: the box, then what they sent. Watch recording
 * once the teacher uploaded the video of the session.
 */
export function PastSessionCard({
  t,
  locale,
  session,
  timeZone,
  childName,
  onReply,
  opened,
}: Props) {
  const card = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!opened) return;
    card.current?.scrollIntoView({ block: "center" });
    if (opened === "read") card.current?.focus({ preventScroll: true });
  }, [opened]);
  const start = zonedNow(new Date(session.startsAt), timeZone);
  const end = zonedNow(new Date(session.endsAt), timeZone);
  const teacher = session.teacherName ?? t.teacherFallback;
  const group = session.kind === "group";
  const Audience = group ? UsersIcon : UserIcon;
  const { note } = session;
  const written = note && happenedAt(locale, note.createdAt, timeZone, new Date());
  return (
    <li
      ref={card}
      tabIndex={-1}
      className="flex flex-col gap-3 rounded-button border border-line bg-surface p-4 focus:outline-none"
    >
      <div className="flex items-start gap-4">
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
      </div>
      {session.recording && (
        <WatchRecording
          t={t.past}
          closeLabel={t.past.close}
          childId={session.childId}
          lesson={session.recording}
          title={session.title ?? t.past.untitled}
        />
      )}
      {note && written && (
        <>
          <div className="flex flex-col gap-1 rounded-2xl bg-surface-muted p-3">
            <p className="flex flex-wrap items-center gap-x-2 text-sm leading-6">
              <MessageCircleIcon className="size-4 shrink-0 text-link" />
              <span className="font-bold text-ink">{t.past.note}</span>
              <span className="font-medium text-ink-muted">
                {fill(t.past.noteTime, { day: written.day, time: written.time })}
              </span>
            </p>
            <p className="text-sm leading-[22px] font-medium whitespace-pre-line text-ink rtl:leading-6">
              <bdi>{note.text}</bdi>
            </p>
          </div>
          {note.reply ? (
            <SentReply reply={note.reply} timeZone={timeZone} />
          ) : (
            <ReplyForm
              id={`reply-${note.id}`}
              name={teacher}
              maxLength={SESSION_NOTE_MAX_LENGTH}
              focusFirst={opened === "reply"}
              send={onReply}
            />
          )}
        </>
      )}
    </li>
  );
}
