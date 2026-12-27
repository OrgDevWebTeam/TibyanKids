import { useEffect, useRef, useState } from "react";
import { AlertBanner } from "@tibyan/ui";
import { Link, useLoaderData, useLocation } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { ArrowBackIcon, CalendarIcon, ClockIcon } from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, isolate, lessonHours, longDay, zoneName } from "@/shared/utils/session-format";
import { type CalendarDay, daysBetween, zonedNow } from "@/shared/utils/weekly-time";
import {
  type LessonNote,
  type PastLesson,
  listPastLessons,
} from "@/features/teacher/api/past-lessons-api";
import { type TeacherBooking, listBookings } from "@/features/teacher/api/bookings-api";
import { joinLesson, markReplyRead } from "@/features/teacher/api/lesson-api";
import { teacherZone } from "@/features/teacher/utils/teacher-zone";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  Detail,
  JoinBlock,
  type LessonState,
  StatusChip,
  SummaryCard,
  ParentNoteDetail,
  lessonState,
} from "@/features/teacher/components/session-parts";
import { NotesCard } from "@/features/teacher/components/session-notes";
import { TitleDetail, type TitleSource } from "@/features/teacher/components/session-title";
import { RecordingCard } from "@/features/teacher/components/session-recording-card";
import { SubmitCard } from "@/features/teacher/components/submit-card";

// Session details (Figma "tibyan v2", Teacher section 3): an upcoming session (Upcoming, Teacher
// sets title, Title set by you, Live now) or a past one: the note, and the video of the session, which
// only the child's parent can watch. Both are drafts until the teacher submits them together.

type Data = { bookings: ApiResult<TeacherBooking[]>; past: ApiResult<PastLesson[]> };

/** Reads the teacher's sessions. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [bookings, past] = await Promise.all([
    listBookings(session.token),
    listPastLessons(session.token),
  ]);
  return { bookings, past };
}

/** The session chosen in a list, kept in the history entry: a past one has its date too. */
type Chosen = { bookingId?: string; date?: string } | null;

/** "2026-12-02" as a calendar day. */
function dayOf(date: string): CalendarDay {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return { year, month, day };
}

/** Who set the title of the booking's lesson on `date`. */
function titleSource(booking: TeacherBooking, date: string): TitleSource {
  if (booking.topics?.some((item) => item.date === date)) return "you";
  return booking.topic ? "parent" : "none";
}

/** One session. */
export function Component() {
  const { bookings, past } = useLoaderData<Data>();
  const chosen = useLocation().state as Chosen;
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;

  const back = (
    <Link
      to={`/${locale}/teacher/sessions${chosen?.date ? "/past" : ""}`}
      className={`inline-flex items-center gap-2 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
    >
      <ArrowBackIcon className="size-5 shrink-0 rtl:-scale-x-100" />
      {t.back}
    </Link>
  );
  const header = (
    <div className="flex flex-col gap-2">
      {back}
      <h1 className="text-[2rem] leading-12 font-bold text-ink">{t.detailTitle}</h1>
    </div>
  );

  const pastLesson =
    chosen?.date && past.ok
      ? past.data.find((item) => item.bookingId === chosen.bookingId && item.date === chosen.date)
      : undefined;
  const booking =
    !chosen?.date && bookings.ok
      ? bookings.data.find((item) => item.id === chosen?.bookingId && item.nextLesson)
      : undefined;
  const loaded = chosen?.date ? past.ok : bookings.ok;

  if (!pastLesson && !booking) {
    return (
      <>
        <PageTitle title={t.detailTitle} />
        {header}
        {loaded ? <AlertBanner tone="info">{t.gone}</AlertBanner> : <LoadFailed />}
      </>
    );
  }

  return (
    <>
      <PageTitle title={t.detailTitle} />
      {header}
      {pastLesson && <PastSession lesson={pastLesson} />}
      {booking && <UpcomingSession booking={booking} />}
    </>
  );
}

const GRID = "grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_328px] xl:items-start";

/** The child, the date and hour, and the title: the first card of both kinds of session. */
function SessionCard({
  name,
  day,
  start,
  end,
  timeZone,
  state,
  children,
}: {
  name: string;
  day: CalendarDay;
  start: string;
  end: string;
  timeZone: string;
  /** Shown beside the child only once the session is over, as in the Past frames. */
  state?: LessonState;
  children: React.ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const now = new Date();
  const date = longDay(locale, day);
  const today = daysBetween(zonedNow(now, timeZone).today, day) === 0;
  const zone = zoneName(locale, dict.teacher.zone, timeZone, now);
  return (
    <section aria-labelledby="session-child" className={TEACHER_CARD}>
      <div className="flex items-center gap-3">
        <Avatar name={name} size="header" />
        <div className="flex min-w-0 flex-1 flex-col">
          <bdi
            id="session-child"
            className="max-w-full self-start truncate text-xl leading-7 font-bold text-ink"
          >
            {name}
          </bdi>
          <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.kind}</span>
        </div>
        {state && <StatusChip state={state} />}
      </div>
      <dl className="flex flex-col gap-4 border-t border-line pt-4">
        <Detail icon={<CalendarIcon className="size-5" />} label={t.date}>
          {today ? fill(t.todayDate, { date }) : date}
        </Detail>
        <Detail icon={<ClockIcon className="size-5" />} label={t.hour}>
          {fill(t.hourValue, { time: lessonHours(locale, start, end), zone })}
        </Detail>
        {children}
      </dl>
    </section>
  );
}

/** A hint for the title, from the child's level and what they find hard. */
function useTitleHint(booking: TeacherBooking, name: string): string | undefined {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const subject = booking.subject ?? "quran";
  const number = booking.levels?.[subject];
  const level =
    number === null || number === undefined
      ? undefined
      : fill(t.levelValue, { subject: dict.sessions.subjects[subject], level: String(number) });
  // The gap is a Quran ayah, so an Arabic session leaves it out
  const found = subject === "quran" ? booking.biggestGap : null;
  const gap = found
    ? fill(t.gapValue, {
        surah: found.name?.[locale] ?? String(found.surah),
        ayah: String(found.ayah),
      })
    : undefined;
  const who = isolate(name);
  if (level && gap) return fill(t.titleFrom, { name: who, level, gap });
  if (level) return fill(t.titleFromLevel, { name: who, level });
  if (gap) return fill(t.titleFromGap, { name: who, gap });
  return undefined;
}

/** A session that is still ahead. */
function UpcomingSession({ booking }: { booking: TeacherBooking }) {
  // Only bookings with a next lesson come here
  const next = booking.nextLesson!;
  const name = booking.child?.name ?? "";
  const [title, setTitle] = useState(next.topic);
  const [source, setSource] = useState(() => titleSource(booking, next.date));
  const state = lessonState(next.startsAt, next.endsAt);
  const hint = useTitleHint(booking, name);

  return (
    <div className={GRID}>
      <SessionCard
        name={name}
        day={dayOf(next.day ?? next.date)}
        start={booking.start}
        end={booking.end}
        timeZone={booking.timeZone}
      >
        <TitleDetail
          title={title}
          subject={booking.subject}
          source={title ? source : "none"}
          hint={hint}
          childName={name}
          lesson={{ bookingId: booking.id, date: next.date }}
          onSaved={(saved) => {
            setTitle(saved);
            setSource("you");
          }}
        />
        {booking.parentNote && <ParentNoteDetail note={booking.parentNote} />}
      </SessionCard>
      <SummaryCard state={state} note={null} card={TEACHER_CARD}>
        <JoinBlock
          join={(token) => joinLesson(token, booking.id)}
          start={booking.start}
          state={state}
        />
      </SummaryCard>
    </div>
  );
}

/** A session that is over: its title, the note to the parent, and the summary. */
function PastSession({ lesson }: { lesson: PastLesson }) {
  const [note, setNote] = useState<LessonNote | null>(lesson.note);
  const [recording, setRecording] = useState(lesson.recording);
  const [writing, setWriting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const draft = note?.submitted === false || recording?.submitted === false;
  const name = lesson.child?.name ?? "";
  const timeZone = teacherZone();

  // Opening the session reads the parent's new reply: Past stops showing "New reply"
  const unread = lesson.newReply ? lesson.note?.id : undefined;
  const marked = useRef<string | undefined>(undefined);
  useEffect(() => {
    const session = getSession();
    if (!unread || marked.current === unread || session.status !== "signed-in") return;
    marked.current = unread;
    void markReplyRead(session.token, unread);
  }, [unread]);

  return (
    <div className={GRID}>
      <div className="flex flex-col gap-4 lg:gap-6">
        <SessionCard
          name={name}
          day={dayOf(lesson.day ?? lesson.date)}
          start={lesson.start}
          end={lesson.end}
          timeZone={timeZone}
          state="ended"
        >
          {lesson.topic && (
            <TitleDetail
              title={lesson.topic}
              subject={lesson.subject}
              source={null}
              childName={name}
            />
          )}
        </SessionCard>
        {lesson.child && (
          <NotesCard
            lesson={{ bookingId: lesson.bookingId, date: lesson.date }}
            childName={name}
            note={note}
            timeZone={timeZone}
            card={TEACHER_CARD}
            onChange={setNote}
            onWriting={setWriting}
          />
        )}
        {lesson.child && (
          <RecordingCard
            lesson={{ bookingId: lesson.bookingId, date: lesson.date }}
            childName={name}
            recording={recording}
            timeZone={timeZone}
            card={TEACHER_CARD}
            onChange={setRecording}
            onUploading={setUploading}
          />
        )}
        {lesson.child && draft && (
          <SubmitCard
            lesson={{ bookingId: lesson.bookingId, date: lesson.date }}
            childName={name}
            busy={writing || uploading}
            card={TEACHER_CARD}
            onSubmitted={(sent) => {
              setNote(sent.note);
              setRecording(sent.recording);
            }}
          />
        )}
      </div>
      <SummaryCard state="ended" note={note} recording={recording} card={TEACHER_CARD} />
    </div>
  );
}
