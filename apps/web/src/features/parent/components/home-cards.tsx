import { Button } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { childPage } from "@/shared/utils/child-address";
import {
  BookOpenIcon,
  CircleCheckIcon,
  ClockIcon,
  MapIcon,
  PauseIcon,
  PlayIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar } from "@/shared/components/parent-frame";
import { type StoryDecisions } from "@/features/parent/api/growth-api";
import {
  DOMAIN,
  domainColours,
  GROWTH_CARDS,
  type GrowthCard,
} from "@/features/parent/utils/growth-cards";
import {
  getVoice,
  latestFromTeacher,
  listMessages,
  markRead,
  replyTo,
  sendReply,
  type TeacherMessage,
} from "@/features/parent/api/messages-api";
import { getQuranProgress, type QuranProgress } from "@/features/parent/utils/quran-progress";
import { listTeachers, type Teacher } from "@/shared/api/sessions-api";
import { formatAgo, formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getChildTeacherProfile, type Subject } from "@/shared/api/teacher-profile";
import { getSession } from "@/shared/session/session-store";
import { HOME_CARD, HOME_LINK, HomeCardHeader } from "./home-card";

// The dashboard home's cards beside the week (Figma "Parent Dashboard", section 1): the teacher's
// latest message, Quran progress and "From the growth map". Each shows only when its API has
// something to say, so the home never waits on them or shows their errors: their own tabs do.

const CHIP =
  "inline-flex items-center gap-1.5 self-start rounded-full px-3 py-1 text-caption leading-none font-extrabold";

/** Quran progress: where the child is, how much of the surah is memorized, and what waits. */
export function QuranCard({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;
  const [progress, setProgress] = useState<QuranProgress | null>(null);

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    void getQuranProgress(session.token, childId).then((result) => {
      if (live && result.ok) setProgress(result.data);
    });
    return () => {
      live = false;
    };
  }, [childId]);

  const current = progress?.current;
  if (!progress || !current) return null;
  const place = dict.quranProgress.place
    .replace("{surah}", current.name[locale])
    .replace("{ayah}", formatNumber(locale, current.ayah));
  const percent = `${formatNumber(locale, current.percent)}%`;

  return (
    <article aria-labelledby="home-quran" className={HOME_CARD}>
      <HomeCardHeader
        id="home-quran"
        icon={<BookOpenIcon />}
        title={t.tabs.quran}
        sub={place}
        end={
          <Link to={childPage(locale, "quran", childId)} className={HOME_LINK}>
            {t.quranCard.open}
          </Link>
        }
      />
      <div
        role="meter"
        aria-label={place}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={current.percent}
        aria-valuetext={percent}
        className="h-2 overflow-hidden rounded-full bg-line"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${current.percent}%` }} />
      </div>
      {progress.waitingForTeacher > 0 && (
        <span className={`${CHIP} bg-warning-tint text-warning`}>
          <ClockIcon className="size-4 shrink-0" />
          {plural(locale, progress.waitingForTeacher, t.quranCard.waiting)}
        </span>
      )}
    </article>
  );
}

type Latest = {
  teacher: Teacher;
  message: TeacherMessage;
  /** What the teacher teaches, from their profile ("Quran teacher"); empty when it cannot load. */
  subjects: Subject[];
  /** The parent's one reply to the message, or null before they reply. */
  reply: TeacherMessage | null;
};

/**
 * The teacher's latest message about the child, of all the child's teachers, with what that
 * teacher teaches (GET /children/:id/teachers/:teacherId/profile, docs/contracts/teacher-profile.md)
 * and the parent's reply to it. Showing an unread message marks it read (PATCH …/messages/read):
 * "New" shows this time and not the next.
 */
function useLatestMessage(childId: string) {
  const [latest, setLatest] = useState<Latest | null>(null);
  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    void (async () => {
      const teachers = await listTeachers(session.token, childId);
      if (!teachers.ok) return;
      const found = await Promise.all(
        teachers.data.teachers.map(async (teacher) => {
          const messages = await listMessages(session.token, childId, teacher.id);
          // Newest first: the first from the teacher is their latest.
          const message = messages.ok
            ? messages.data.find((item) => item.from === "teacher")
            : undefined;
          return message && messages.ok
            ? [{ teacher, message, reply: replyTo(messages.data, message) }]
            : [];
        }),
      );
      const newest = latestFromTeacher(found.flat());
      if (!newest) return;
      const profile = await getChildTeacherProfile(session.token, childId, newest.teacher.id);
      const subjects = profile.ok ? profile.data.subjects : [];
      if (!live) return;
      setLatest({ ...newest, subjects });
      if (newest.message.readAt === null) {
        void markRead(session.token, childId, newest.teacher.id, newest.message.id);
      }
    })();
    return () => {
      live = false;
    };
  }, [childId]);

  /** Keeps the reply just sent, so the card shows it in place of the box. */
  const replied = (reply: TeacherMessage) =>
    setLatest((current) => (current ? { ...current, reply } : current));
  return { latest, replied };
}

/**
 * The parent's one reply to the message (PD/Session card's Reply composer, Ola 14/12): "Reply"
 * opens it in the card; once sent, the card shows "Your reply" and no box again.
 */
export function ReplyComposer({
  childId,
  teacherId,
  name,
  onSent,
}: {
  childId: string;
  teacherId: string;
  name: string;
  onSent: (reply: TeacherMessage) => void;
}) {
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);

  async function send(text: string) {
    const session = getSession();
    if (session.status !== "signed-in") return false;
    const result = await sendReply(session.token, childId, teacherId, text);
    if (result.ok) onSent(result.data);
    return result.ok;
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-expanded={false}
        onClick={() => setOpen(true)}
        className={`${HOME_LINK} self-start`}
      >
        {dict.dashboard.teacherCard.reply}
      </button>
    );
  }
  return (
    <ReplyForm
      id={`reply-${teacherId}`}
      name={name}
      maxLength={REPLY_LIMIT}
      focusFirst
      send={send}
    />
  );
}

/**
 * The reply box of PD/Session card: "Your reply to" the teacher, Optional, the text, that it is
 * once, and Send reply. `send` says whether the reply went; its owner then shows it.
 */
export function ReplyForm({
  id,
  name,
  maxLength,
  focusFirst = false,
  send,
}: {
  id: string;
  name: string;
  maxLength: number;
  /** When the parent opened the box themselves. */
  focusFirst?: boolean;
  send: (text: string) => Promise<boolean>;
}) {
  const { dict } = useI18n();
  const t = dict.dashboard.teacherCard;
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (focusFirst) box.current?.focus();
  }, [focusFirst]);

  async function submit() {
    const reply = text.trim();
    if (!reply) return box.current?.focus();
    setSending(true);
    setFailed(false);
    const sent = await send(reply);
    setSending(false);
    setFailed(!sent);
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm leading-6 font-bold text-ink">
          {fill(t.replyTo, { name })}
        </label>
        <span className="text-sm leading-6 font-bold text-ink-muted">{t.optional}</span>
      </div>
      <textarea
        ref={box}
        id={id}
        value={text}
        dir="auto"
        maxLength={maxLength}
        placeholder={t.placeholder}
        aria-describedby={`${id}-once`}
        onChange={(event) => setText(event.target.value)}
        className="h-30 resize-none rounded-xl border-2 border-control bg-surface p-4 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover focus:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      <p id={`${id}-once`} className="text-caption font-medium text-ink-muted">
        {t.once}
      </p>
      {failed && (
        <p role="alert" className="text-caption font-medium text-danger">
          {t.sendFailed}
        </p>
      )}
      <Button type="submit" className="self-start" disabled={sending}>
        {t.send}
      </Button>
    </form>
  );
}

// The API takes up to 1000 characters (docs/contracts/teacher-messages.md).
const REPLY_LIMIT = 1000;

/** "Your reply" with when it was sent, the reply, and that each note takes one reply. */
export function SentReply({
  reply,
  timeZone,
}: {
  reply: Pick<TeacherMessage, "text" | "createdAt">;
  /** The family's, where the page has it; else the device's. */
  timeZone?: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.teacherCard;
  // "Mon 14 Dec, 8:30 AM" / "الاثنين 14 ديسمبر، 8:30 ص", as the design writes it.
  const date = new Date(reply.createdAt);
  const day = (["weekday", "day", "month"] as const)
    .map((part) =>
      formatDate(locale, date, { timeZone, [part]: part === "day" ? "numeric" : "short" }),
    )
    .join(" ");
  const time = formatDate(locale, date, { timeZone, hour: "numeric", minute: "2-digit" });
  const when = `${day}${locale === "ar" ? "، " : ", "}${time}`;
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-secondary p-4">
      <p className="flex flex-wrap items-center gap-x-2 text-sm leading-6">
        <CircleCheckIcon className="size-4 shrink-0 text-link" />
        <span className="font-bold text-ink">{t.yourReply}</span>
        <span className="font-medium text-ink-muted">{when}</span>
      </p>
      <p className="leading-6 font-medium text-ink rtl:leading-7">
        <bdi>{reply.text}</bdi>
      </p>
      <p className="text-sm leading-5 font-medium text-ink-muted">{t.sent}</p>
    </div>
  );
}

/**
 * Teacher message: the teacher, what they teach, when, "New" until the parent has seen it, the
 * message with its voice, and the parent's one reply (Reply opens the box in the card).
 */
export function TeacherMessageCard({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.teacherCard;
  const { latest, replied } = useLatestMessage(childId);
  if (!latest) return null;

  const { teacher, message, subjects, reply } = latest;
  const subject = subjects[0];
  const role = subject && t.roles[subject];
  const name = teacher.name ?? role ?? "";
  const sub = [role, formatAgo(locale, new Date(message.createdAt), new Date())]
    .filter(Boolean)
    .join(" · ");
  const quote = locale === "ar" ? `«${message.text}»` : `“${message.text}”`;

  return (
    <article aria-labelledby="home-teacher" className={HOME_CARD}>
      <div className="flex items-start gap-3">
        <Avatar name={name} size="row" letters={2} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 id="home-teacher" className="text-lg leading-6 font-bold text-ink">
            <bdi>{name}</bdi>
          </h3>
          <p className="text-caption text-ink-muted">{sub}</p>
        </div>
        {message.readAt === null && (
          <span className={`${CHIP} bg-secondary text-on-secondary`}>{t.new}</span>
        )}
      </div>
      {(message.text || message.hasVoice) && (
        <div className="flex flex-col gap-3 rounded-2xl bg-raised p-4">
          {message.text && (
            <p className="leading-6 font-medium text-ink rtl:leading-7">
              <bdi>{quote}</bdi>
            </p>
          )}
          {message.hasVoice && (
            <VoicePlayer childId={childId} teacherId={teacher.id} messageId={message.id} />
          )}
        </div>
      )}
      {reply ? (
        <SentReply reply={reply} />
      ) : (
        <ReplyComposer
          key={message.id}
          childId={childId}
          teacherId={teacher.id}
          name={name}
          onSent={replied}
        />
      )}
    </article>
  );
}

// The voice's bars: drawn, not measured.
const BARS = [10, 18, 8, 22, 14, 26, 12, 20, 9, 24, 16, 11, 22, 8, 18, 13, 24, 10, 16, 8];

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** The voice message: play and pause, the bars, and its length once it is loaded. */
function VoicePlayer({
  childId,
  teacherId,
  messageId,
}: {
  childId: string;
  teacherId: string;
  messageId: string;
}) {
  const { dict } = useI18n();
  const t = dict.dashboard.teacherCard;
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [length, setLength] = useState<number>();
  const [failed, setFailed] = useState(false);

  // Leaving the page stops the voice and frees it.
  useEffect(
    () => () => {
      const player = audio.current;
      if (!player) return;
      player.pause();
      URL.revokeObjectURL(player.src);
    },
    [],
  );

  async function toggle() {
    const player = audio.current;
    if (player) {
      if (playing) player.pause();
      else void player.play().catch(() => setFailed(true));
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    const voice = await getVoice(session.token, childId, teacherId, messageId);
    if (!voice.ok) return setFailed(true);
    const next = new Audio(URL.createObjectURL(voice.data));
    next.onplay = () => setPlaying(true);
    next.onpause = () => setPlaying(false);
    next.onloadedmetadata = () => {
      if (Number.isFinite(next.duration)) setLength(next.duration);
    };
    audio.current = next;
    void next.play().catch(() => setFailed(true));
  }

  if (failed) {
    return (
      <p role="alert" className="text-sm leading-[22px] font-medium text-ink-muted">
        {t.voiceFailed}
      </p>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-full bg-surface p-1.5 pe-4">
      <button
        type="button"
        aria-label={playing ? t.pause : t.play}
        onClick={() => void toggle()}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4 fill-current" />}
      </button>
      <span aria-hidden="true" className="flex h-7 flex-1 items-center justify-between gap-0.5">
        {BARS.map((height, index) => (
          <span
            key={index}
            className="w-0.5 rounded-full bg-primary/50"
            style={{ height: `${height}px` }}
          />
        ))}
      </span>
      {length !== undefined && (
        <span dir="ltr" className="text-caption font-bold text-ink-muted">
          {clock(length)}
        </span>
      )}
    </div>
  );
}

const isGrowthCard = (domain: string): domain is GrowthCard =>
  (GROWTH_CARDS as readonly string[]).includes(domain);

/** From the growth map: the week's story decisions, and the value they show, in its domain's colours. */
export function GrowthMapCard({ stories }: { stories: StoryDecisions }) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.growthCard;
  const coloured = isGrowthCard(stories.domain);
  const tint = coloured
    ? "bg-[var(--growth-tint)] text-[var(--growth-text)]"
    : "bg-secondary text-on-secondary";
  // The chip names the value; without one (more than one skill) the line stands alone.
  const chip =
    stories.value &&
    t.trends[stories.trend]
      .replace("{domain}", dict.familyTasks.domains[stories.domain])
      .replace("{value}", stories.value[locale]);

  return (
    <article
      aria-labelledby="home-growth"
      className={`${HOME_CARD} ${coloured ? DOMAIN : ""}`}
      style={coloured ? domainColours(stories.domain as GrowthCard) : undefined}
    >
      <HomeCardHeader
        id="home-growth"
        icon={<MapIcon />}
        title={t.title}
        sub={t.sub}
        bubble={tint}
      />
      <p className="leading-6 font-medium text-ink rtl:leading-7">{stories.line[locale]}</p>
      {chip && <span className={`${CHIP} ${tint}`}>{chip}</span>}
    </article>
  );
}
