import { type ReactNode, useState } from "react";
import { AlertBanner, Button } from "@tibyan/ui";
import { CircleCheckIcon, MessageCircleIcon, UserIcon } from "@/shared/components/dashboard-icons";
import { VideoIcon } from "@/shared/components/session-icons";
import { fill, formatTime } from "@/shared/utils/session-format";
import { toMinute } from "@/shared/utils/weekly-time";
import type { JoinResult } from "@/features/teacher/api/lesson-api";
import type { LessonNote, SessionRecording } from "@/features/teacher/api/past-lessons-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// The parts of Reserved sessions (Figma "tibyan v2", Teacher section 3) that the lists and the
// session's page share: the status, Join, the title and the note to the parent.

/** Before the session, while it is on (Live now), or after it. */
export type LessonState = "upcoming" | "live" | "ended";

export function lessonState(startsAt: string, endsAt: string, now = new Date()): LessonState {
  if (now < new Date(startsAt)) return "upcoming";
  return now < new Date(endsAt) ? "live" : "ended";
}

export const CHIP = "rounded-full px-3 py-0.5 text-sm leading-[22px] font-bold whitespace-nowrap";

/** Status · Upcoming, Live now or Session ended. */
export function StatusChip({ state }: { state: LessonState }) {
  const t = useI18n().dict.teacher.sessions;
  const label = { upcoming: t.upcomingTag, live: t.liveTag, ended: t.endedTag }[state];
  const tone =
    state === "ended" ? "bg-surface-muted text-ink-muted" : "bg-secondary text-on-secondary";
  return <span className={`${CHIP} ${tone}`}>{label}</span>;
}

/** A line of the session: a round icon, a small label and the value under it. */
export function Detail({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <dt className="text-sm leading-6 font-medium text-ink-muted">{label}</dt>
        <dd className="leading-6 font-bold text-ink">{children}</dd>
      </div>
    </div>
  );
}

/**
 * Join session: pressable while the session is on. The link is asked for only when pressed (the
 * API writes the join down), in a tab opened at once so the browser does not block it.
 */
export function JoinBlock({
  join: askRoom,
  start,
  state,
  noLink,
}: {
  /** Asks the API for the session's room. */
  join: (token: string) => Promise<JoinResult>;
  /** "HH:MM", in the family time zone. */
  start: string;
  state: LessonState;
  /** What to say when the session has no link yet; by default, to add it in Availability. */
  noLink?: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const time = formatTime(locale, toMinute(start));

  const join = async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    const tab = window.open("", "_blank");
    setBusy(true);
    setProblem(undefined);
    const result = await askRoom(session.token);
    setBusy(false);
    if (result.status === "open" && tab) {
      tab.opener = null;
      tab.location.href = result.url;
      return;
    }
    tab?.close();
    if (result.status === "open") window.location.assign(result.url);
    else setProblem(result.status === "no_link" ? (noLink ?? t.noLink) : t.joinFailed);
  };

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="primary"
        fullWidth
        disabled={state !== "live" || busy}
        onClick={() => void join()}
      >
        {t.join}
      </Button>
      <p className="text-center text-sm leading-[22px] font-medium text-ink-muted">
        {fill(state === "live" ? t.startedAt : t.opensAt, { time })}
      </p>
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
    </div>
  );
}

/** What the parent wrote for the teacher when booking. */
export function ParentNoteDetail({ note }: { note: string }) {
  const t = useI18n().dict.teacher.sessions;
  return (
    <Detail icon={<UserIcon className="size-5" />} label={t.parentNote}>
      <p dir="auto" className="whitespace-pre-line">
        {note}
      </p>
    </Detail>
  );
}

/** Session summary: the status, then the note and the recording after the session. */
export function SummaryCard({
  state,
  note,
  recording = null,
  card,
  children,
}: {
  state: LessonState;
  note: LessonNote | null;
  recording?: SessionRecording | null;
  card: string;
  children?: ReactNode;
}) {
  const t = useI18n().dict.teacher.sessions;
  const ended = state === "ended";
  return (
    <section aria-labelledby="session-summary" className={card}>
      <h2 id="session-summary" className="leading-6 font-bold text-ink">
        {t.summary}
      </h2>
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <span className="flex-1 text-sm leading-[22px] font-medium text-ink-muted">{t.status}</span>
        <StatusChip state={state} />
      </div>
      <dl className="flex flex-col gap-3">
        <Detail
          icon={
            note?.submitted ? (
              <CircleCheckIcon className="size-5" />
            ) : (
              <MessageCircleIcon className="size-5" />
            )
          }
          label={t.noteToParent}
        >
          {!ended
            ? t.afterSession
            : !note
              ? t.notWritten
              : note.submitted
                ? t.submit.done
                : t.submit.draft}
        </Detail>
        <Detail
          icon={
            recording?.submitted ? (
              <CircleCheckIcon className="size-5" />
            ) : (
              <VideoIcon className="size-5" />
            )
          }
          label={t.recording}
        >
          {!ended
            ? t.afterSession
            : !recording
              ? t.notUploaded
              : recording.submitted
                ? t.submit.done
                : t.submit.draft}
        </Detail>
      </dl>
      {!ended && <p className="text-sm leading-6 font-medium text-ink-muted">{t.afterHelp}</p>}
      {children}
    </section>
  );
}
