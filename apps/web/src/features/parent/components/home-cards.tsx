import { useEffect, useState } from "react";
import { Link } from "react-router";
import { childPage } from "@/shared/utils/child-address";
import { BookOpenIcon, ClockIcon, MapIcon } from "@/shared/components/dashboard-icons";
import { Avatar } from "@/shared/components/frame-look";
import type { StoryDecisions } from "@/features/parent/api/growth-api";
import {
  DOMAIN,
  domainColours,
  GROWTH_CARDS,
  type GrowthCard,
} from "@/features/parent/utils/growth-cards";
import {
  latestFromTeacher,
  listMessages,
  markRead,
  replyTo,
  type TeacherMessage,
} from "@/features/parent/api/messages-api";
import { getQuranProgress, type QuranProgress } from "@/features/parent/utils/quran-progress";
import { listTeachers, type Teacher } from "@/shared/api/sessions-api";
import { formatAgo, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getChildTeacherProfile, type Subject } from "@/shared/api/teacher-profile";
import { getSession } from "@/shared/session/session-store";
import { HOME_CARD, HOME_LINK, HomeCardHeader } from "./home-card";
import { ReplyComposer, SentReply } from "./message-composer";
import { VoicePlayer } from "./voice-player";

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
