import { AlertBanner, Button, EmptyState } from "@tibyan/ui";
import { useEffect, useId, useRef, useState } from "react";
import { useLoaderData, useLocation, useRevalidator } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import {
  CalendarIcon,
  CircleCheckIcon,
  ClockIcon,
  MessageCircleIcon,
} from "@/features/dashboard/dashboard-icons";
import { Avatar } from "@/features/dashboard/parent-frame";
import { TEACHER_CARD } from "@/features/dashboard/teacher-frame";
import {
  fill,
  happenedAt,
  isolate,
  lessonHours,
  longDay,
  zoneName,
} from "@/features/sessions/session-format";
import { isNewReply, markReplyRead } from "@/features/teacher/lesson-notes";
import {
  LESSON_NOTE_MAX_LENGTH,
  type LessonNote,
  type PastLesson,
  listPastLessons,
  sendLessonNote,
} from "@/features/teacher/teacher-api";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { BackToSessions, FAMILY_TIME_ZONE, SessionDetail } from "./sessions-states";

// Session details, Past (Figma "tibyan v2", Teacher section 3: No notes yet, Note open, Note sent,
// and section 12: Parent replied). The note to the child's parent, and their one reply. The design's
// voice message and session recording wait for their API.

export async function loader(): Promise<ApiResult<PastLesson[]>> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return listPastLessons(session.token);
}

const ENDED_TAG =
  "rounded-full bg-surface-muted px-3 py-0.5 text-sm leading-[22px] font-bold whitespace-nowrap text-ink-muted";

export function Component() {
  const result = useLoaderData<ApiResult<PastLesson[]>>();
  // The session chosen in the list, kept in the history entry (`location.state`).
  const chosen = useLocation().state as { bookingId?: string; date?: string } | null;
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const lesson = result.ok
    ? result.data.find((item) => item.bookingId === chosen?.bookingId && item.date === chosen.date)
    : undefined;

  if (!result.ok || !lesson) {
    return (
      <>
        <PageTitle title={t.detailTitle} />
        <BackToSessions tab="past" />
        {result.ok ? <AlertBanner tone="info">{t.pastGone}</AlertBanner> : <LoadFailed />}
      </>
    );
  }

  const name = lesson.child?.name ?? "";
  const [year = 0, month = 1, day = 1] = lesson.date.split("-").map(Number);
  const zone = zoneName(locale, dict.teacher.zone, FAMILY_TIME_ZONE, new Date());

  return (
    <>
      <PageTitle title={t.detailTitle} />
      <div className="flex flex-col gap-2">
        <BackToSessions tab="past" />
        <h1 className="text-[2rem] leading-12 font-bold text-ink">{t.detailTitle}</h1>
      </div>

      <div className="grid gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_328px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          <section aria-labelledby="session-child" className={TEACHER_CARD}>
            <div className="flex items-center gap-3">
              <Avatar name={name} size="sidebar" />
              <div className="flex min-w-0 flex-1 flex-col">
                <bdi
                  id="session-child"
                  className="max-w-full self-start truncate text-xl leading-7 font-bold text-ink"
                >
                  {name}
                </bdi>
                <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.kind}</span>
              </div>
              <span className={ENDED_TAG}>{t.endedTag}</span>
            </div>
            <dl className="flex flex-col gap-4 border-t border-line pt-4">
              <SessionDetail icon={<CalendarIcon className="size-5" />} label={t.date}>
                {longDay(locale, { year, month, day })}
              </SessionDetail>
              <SessionDetail icon={<ClockIcon className="size-5" />} label={t.hour}>
                {fill(t.hourValue, { time: lessonHours(locale, lesson.start, lesson.end), zone })}
              </SessionDetail>
            </dl>
          </section>
          <Notes key={`${lesson.bookingId}-${lesson.date}`} lesson={lesson} name={name} />
        </div>

        <section aria-labelledby="session-summary" className={TEACHER_CARD}>
          <h2 id="session-summary" className="leading-6 font-bold text-ink">
            {t.summary}
          </h2>
          <div className="flex items-center gap-3">
            <span className="flex-1 text-sm leading-[22px] font-medium text-ink-muted">
              {t.status}
            </span>
            <span className={ENDED_TAG}>{t.endedTag}</span>
          </div>
          <dl className="flex flex-col gap-3 border-t border-line pt-4">
            <SessionDetail
              icon={
                lesson.note ? (
                  <CircleCheckIcon className="size-5" />
                ) : (
                  <MessageCircleIcon className="size-5" />
                )
              }
              label={t.noteToParent}
            >
              {lesson.note ? t.note.sentValue : t.note.notSentValue}
            </SessionDetail>
          </dl>
        </section>
      </div>
    </>
  );
}

/** Notes to the child's parent: none yet, the box open, or the note with the parent's reply. */
function Notes({ lesson, name }: { lesson: PastLesson; name: string }) {
  const { dict } = useI18n();
  const t = dict.teacher.sessions.note;
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const child = isolate(name);

  return (
    <section aria-labelledby={titleId} className={TEACHER_CARD}>
      <h2 id={titleId} className="leading-6 font-bold text-ink">
        {fill(t.title, { child })}
      </h2>
      {lesson.note ? (
        <SentNote note={lesson.note} child={child} />
      ) : open ? (
        <NoteForm lesson={lesson} onClose={() => setOpen(false)} />
      ) : (
        <EmptyState
          headingLevel={3}
          icon={<MessageCircleIcon />}
          title={t.emptyTitle}
          description={fill(t.emptyBody, { child })}
          action={<Button onClick={() => setOpen(true)}>{t.send}</Button>}
        />
      )}
    </section>
  );
}

/** How did the session go?: up to 1000 characters, then Cancel and Send note. */
function NoteForm({ lesson, onClose }: { lesson: PastLesson; onClose: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.note;
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const { revalidate } = useRevalidator();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    box.current?.focus();
  }, []);

  async function send() {
    const session = getSession();
    const note = text.trim();
    if (session.status !== "signed-in" || !note) return box.current?.focus();
    setSending(true);
    setFailed(false);
    const result = await sendLessonNote(session.token, lesson, note);
    // Already replied to, from another device: shows the note that is there.
    if (result.ok || result.error.kind === "conflict") await revalidate();
    setSending(false);
    setFailed(!result.ok);
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm leading-6 font-bold text-ink">
          {t.label}
        </label>
        <span dir="ltr" className="text-sm leading-5 font-medium text-ink-muted">
          {[text.length, LESSON_NOTE_MAX_LENGTH].join("/")}
        </span>
      </div>
      <textarea
        ref={box}
        id={id}
        value={text}
        dir={text ? "auto" : locale === "ar" ? "rtl" : "ltr"}
        maxLength={LESSON_NOTE_MAX_LENGTH}
        disabled={sending}
        onChange={(event) => setText(event.target.value)}
        className="field-sizing-content min-h-30 resize-none rounded-xl border-2 border-control bg-surface p-4 leading-6 font-medium text-ink hover:border-control-hover focus:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" disabled={sending} onClick={onClose}>
          {t.cancel}
        </Button>
        <Button type="submit" loading={sending}>
          {t.send}
        </Button>
      </div>
    </form>
  );
}

/** The teacher's note, and under it the parent's reply, New until this device has shown it. */
function SentNote({ note, child }: { note: LessonNote; child: string }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.note;
  const [fresh] = useState(() => isNewReply(note));
  useEffect(() => markReplyRead(note), [note]);
  const when = (iso: string) => {
    const at = happenedAt(locale, iso, FAMILY_TIME_ZONE, new Date());
    return fill(t.time, { day: at.day, time: at.time });
  };

  return (
    <>
      <div className="flex flex-col gap-2 rounded-2xl bg-secondary p-4">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm leading-6">
          <span className="font-bold text-ink">{t.you}</span>
          <span className="font-medium text-ink-muted">{when(note.createdAt)}</span>
        </p>
        <p className="leading-6 font-medium whitespace-pre-line text-ink rtl:leading-7">
          <bdi>{note.text}</bdi>
        </p>
      </div>
      {note.reply && (
        <>
          <div className="flex flex-col gap-2 rounded-2xl border-2 border-line bg-surface p-4">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-info-tint text-info"
              >
                <MessageCircleIcon className="size-5" />
              </span>
              <p className="flex min-w-0 flex-1 flex-col text-sm leading-[22px]">
                <span className="font-bold text-ink">{fill(t.reply, { child })}</span>
                <span className="font-medium text-ink-muted">{when(note.reply.createdAt)}</span>
              </p>
              {fresh && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-tint px-2.5 py-0.5 text-sm leading-5 font-bold text-danger">
                  <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                  {t.new}
                </span>
              )}
            </div>
            <p className="leading-6 font-medium whitespace-pre-line text-ink rtl:leading-7">
              <bdi>{note.reply.text}</bdi>
            </p>
          </div>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.once}</p>
        </>
      )}
    </>
  );
}
