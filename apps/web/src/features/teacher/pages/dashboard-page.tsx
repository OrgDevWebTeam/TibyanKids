import { type ReactNode } from "react";
import {
  Link,
  useLoaderData,
  useSearchParams,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import coralUrl from "@/assets/landing/planet-akhlaq.webp";
import blueUrl from "@/assets/landing/planet-arabic.webp";
import roseUrl from "@/assets/landing/planet-faith.webp";
import greenUrl from "@/assets/landing/planet-future.webp";
import yellowUrl from "@/assets/landing/planet-quran.webp";
import { LoadFailed } from "@/shared/components/load-failed";
import {
  ChevronForwardIcon,
  ClockIcon,
  MessageCircleIcon,
  TriangleAlertIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD, TabLink, TeacherPageHeader } from "@/shared/components/teacher-frame";
import { type Ayah, listAyat } from "@/shared/api/quran-api";
import {
  dayAndMonth,
  fill,
  happenedAt,
  lessonHours,
  shortDay,
} from "@/shared/utils/session-format";
import { type CalendarDay } from "@/shared/utils/weekly-time";
import {
  type DashboardRecitation,
  type DashboardSession,
  type ParentReply,
  type TeacherDashboard,
  getDashboard,
} from "@/features/teacher/api/teacher-dashboard-api";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { noteLine } from "@/features/teacher/utils/note-line";

// The teacher's home (Figma "tibyan v2", Teacher dashboard, 13 · Dashboard). Today or this week:
// five tiles, the lessons, the recitations waiting and the newest parent replies, all from
// GET /teacher/dashboard. Each card leads to its full page.

type Data = { dashboard: ApiResult<TeacherDashboard>; ayat: Ayah[] };

/** Reads the teacher's day. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [dashboard, ayat] = await Promise.all([
    getDashboard(session.token),
    listAyat(session.token),
  ]);
  return { dashboard, ayat: ayat.ok ? ayat.data : [] };
}

/** Switching between Today and This week only filters what is loaded. */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search)
    return false;
  return defaultShouldRevalidate;
}

/** "2026-12-03" as a calendar day. */
function calendarDay(date: string): CalendarDay {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return { year, month, day };
}

/** Numbers stay in Latin digits in both languages, as the design writes them. */
const NUMBER = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

/** Card: the shadow of TEACHER_CARD, used by the tiles too. */
const SHADOW = "shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
const CHIP =
  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm leading-5 font-medium whitespace-nowrap";

/** The admin's first page: how the platform is doing. */
export function Component() {
  const { dashboard, ayat } = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const t = dict.teacher.dashboard;
  const [params, setParams] = useSearchParams();
  const week = params.get("view") === "week";

  if (!dashboard.ok) {
    return (
      <>
        <TeacherPageHeader title={t.title} subtitle="" />
        <LoadFailed />
      </>
    );
  }
  const data = dashboard.data;
  const today = calendarDay(data.today);
  const sessions = week ? data.sessions : data.sessions.filter((s) => s.date === data.today);

  const choose = (view: "today" | "week") =>
    setParams(view === "week" ? { view } : {}, { replace: true, preventScrollReset: true });

  // The design's five flat planets, one picture set for the row (13 · Dashboard)
  const tiles = [
    {
      src: roseUrl,
      value: week ? data.counts.sessionsThisWeek : data.counts.sessionsToday,
      label: week ? t.tiles.sessionsWeek : t.tiles.sessionsToday,
    },
    { src: blueUrl, value: data.counts.recitations, label: t.tiles.recitations },
    { src: yellowUrl, value: data.counts.newReplies, label: t.tiles.replies },
    // Whole hours only: 9.5 shows as 9
    { src: coralUrl, value: Math.floor(data.counts.openMinutes / 60), label: t.tiles.hoursOpen },
    { src: greenUrl, value: data.counts.students, label: t.tiles.students },
  ];

  return (
    <>
      <TeacherPageHeader
        title={t.title}
        subtitle={fill(t.subtitle, { date: dayAndMonth(locale, today) })}
      >
        {/* Tabs · Today / This week: on desktop at the header's end, below it on phones. */}
        <nav aria-label={t.tabsLabel} className="flex">
          <TabLink current={!week} onSelect={() => choose("today")}>
            {t.today}
          </TabLink>
          <TabLink current={week} onSelect={() => choose("week")}>
            {t.week}
          </TabLink>
        </nav>
      </TeacherPageHeader>

      {/* Five tiles: one row on desktop, two columns on phones. */}
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        {tiles.map((tile) => (
          <li
            key={tile.label}
            // Desktop: 24px inside, a 48px planet, 16px, the 40px number and its label 8px below.
            // Phone: 20px inside, a 32px planet, 8px, the number and its label right under it.
            className={`flex flex-col gap-2 rounded-card border border-line bg-surface p-5 lg:gap-4 lg:p-6 ${SHADOW}`}
          >
            <img
              src={tile.src}
              alt=""
              width={48}
              height={48}
              className="h-8 w-12 object-contain lg:size-12"
            />
            <p className="flex flex-col lg:gap-2">
              <span className="text-[2.5rem] leading-12 font-bold text-ink">
                {NUMBER.format(tile.value)}
              </span>
              <span className="text-sm leading-[22px] font-medium text-ink-muted">
                {tile.label}
              </span>
            </p>
          </li>
        ))}
      </ul>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <div className="flex flex-col gap-6">
          <SessionsCard sessions={sessions} week={week} />
          <RecitationsCard recitations={data.recitations} ayat={ayat} timeZone={data.timeZone} />
        </div>
        <RepliesCard replies={data.replies} timeZone={data.timeZone} />
      </div>
    </>
  );
}

/** A card's title and the link to its full page. */
function CardHeader({
  id,
  title,
  to,
  link,
}: {
  id: string;
  title: string;
  to: string;
  link: string;
}) {
  return (
    <div className="flex items-center gap-4">
      <h2 id={id} className="min-w-0 flex-1 text-xl leading-7 font-bold text-ink">
        {title}
      </h2>
      <Link
        to={to}
        className={`shrink-0 rounded-sm leading-6 font-bold text-link underline underline-offset-4 ${FOCUS_RING}`}
      >
        {link}
      </Link>
    </div>
  );
}

/** Says that a card has nothing. */
function Empty({ children }: { children: ReactNode }) {
  return <p className="leading-6 font-medium text-ink-muted">{children}</p>;
}

/** Today's (or this week's) sessions, grouped by day, each opening its session. */
function SessionsCard({ sessions, week }: { sessions: DashboardSession[]; week: boolean }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.dashboard;
  const days = [...new Set(sessions.map((session) => session.date))];

  return (
    <section aria-labelledby="dashboard-sessions" className={TEACHER_CARD}>
      <CardHeader
        id="dashboard-sessions"
        title={week ? t.weekSessions : t.todaySessions}
        to={`/${locale}/teacher/sessions`}
        link={t.seeAllSessions}
      />
      {days.length === 0 && <Empty>{week ? t.noSessionsWeek : t.noSessionsToday}</Empty>}
      {days.map((date) => {
        const lessons = sessions.filter((session) => session.date === date);
        const title = shortDay(locale, calendarDay(date));
        return (
          <section key={date} aria-label={title} className="flex flex-col gap-2">
            {/* Group header: the day, then how many sessions it has. */}
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h3 className="leading-[22px] font-bold text-ink">{title}</h3>
              <p className="text-sm leading-[22px] font-medium text-ink-muted">
                {plural(locale, lessons.length, dict.teacher.sessions.count)}
              </p>
            </div>
            <ul className="flex flex-col gap-2">
              {lessons.map((lesson) => (
                <li key={`${lesson.id}-${lesson.date}`}>
                  <SessionRow lesson={lesson} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

/** A lesson: the child (or the group's title), its day and hours, and its kind. */
function SessionRow({ lesson }: { lesson: DashboardSession }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher;
  const name = lesson.kind === "group" ? (lesson.topic ?? "") : (lesson.child?.name ?? "");
  const oneToOne = lesson.kind === "one_to_one";
  return (
    <Link
      to={`/${locale}/teacher/sessions${oneToOne ? "/details" : ""}`}
      state={oneToOne ? { bookingId: lesson.id } : undefined}
      className={`flex min-h-16 items-center gap-4 rounded-card border border-line bg-surface p-4 hover:bg-surface-muted ${FOCUS_RING}`}
    >
      <Avatar name={name} size="row" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate leading-6 font-bold text-ink">
            <bdi>{name}</bdi>
          </span>
          <span className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
            <ClockIcon className="size-4 shrink-0" />
            {fill(t.sessions.rowTime, {
              day: shortDay(locale, calendarDay(lesson.date)),
              time: lessonHours(locale, lesson.start, lesson.end),
            })}
          </span>
        </div>
        <span className="rounded-full bg-surface-muted px-2.5 py-1 text-sm leading-5 font-bold whitespace-nowrap text-ink-muted">
          {oneToOne ? t.sessions.oneToOne : t.dashboard.group}
        </span>
      </div>
      <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
    </Link>
  );
}

/** The oldest recitations waiting, each opening its review. */
function RecitationsCard({
  recitations,
  ayat,
  timeZone,
}: {
  recitations: DashboardRecitation[];
  ayat: Ayah[];
  timeZone: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher;
  const now = new Date();

  return (
    <section aria-labelledby="dashboard-recitations" className={TEACHER_CARD}>
      <CardHeader
        id="dashboard-recitations"
        title={t.dashboard.recitationsTitle}
        to={`/${locale}/teacher/reviews`}
        link={t.dashboard.openReviews}
      />
      {recitations.length === 0 && <Empty>{t.dashboard.noRecitations}</Empty>}
      <ul className="flex flex-col gap-4">
        {recitations.map((recitation) => {
          const name = recitation.child?.name ?? t.reviews.someStudent;
          const at = happenedAt(locale, recitation.createdAt, timeZone, now);
          const sent = fill(at.today ? t.reviews.sentToday : t.reviews.sentOn, {
            day: at.day,
            time: at.time,
          });
          const reason = ["retry_limit", "reading_limit"].includes(recitation.source)
            ? t.reviews.threeTries
            : t.reviews.aiNotSure;
          return (
            <li key={recitation.id}>
              <Link
                to={`/${locale}/teacher/reviews/recording`}
                state={{ noteId: recitation.id }}
                className={`flex items-center gap-4 rounded-card bg-background px-4 py-3 hover:bg-surface-muted ${FOCUS_RING}`}
              >
                <Avatar name={name} size="sidebar" />
                <div className="flex min-w-0 flex-1 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="leading-6 font-bold text-ink">
                      <bdi>{name}</bdi>
                    </span>
                    <span className="text-sm leading-[22px] font-medium text-ink">
                      {noteLine(t.reviews, locale, ayat, recitation)}
                    </span>
                    <span className="text-sm leading-[22px] font-medium text-ink-muted">
                      {fill(t.dashboard.reason, { reason, sent })}
                    </span>
                  </div>
                  {/* Every recording waiting is the AI's for now: nobody can ask for a review yet. */}
                  <span className={`${CHIP} bg-warning-tint text-warning`}>
                    <TriangleAlertIcon className="size-4 shrink-0" />
                    {t.dashboard.flaggedByAi}
                  </span>
                </div>
                <ChevronForwardIcon className="size-5 shrink-0 text-ink-muted" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The newest parent replies. They are read in the session's notes, under Past sessions. */
function RepliesCard({ replies, timeZone }: { replies: ParentReply[]; timeZone: string }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.dashboard;
  const now = new Date();

  return (
    <section aria-labelledby="dashboard-replies" className={TEACHER_CARD}>
      <CardHeader
        id="dashboard-replies"
        title={t.repliesTitle}
        to={`/${locale}/teacher/sessions/past`}
        link={t.seeMore}
      />
      {replies.length === 0 && <Empty>{t.noReplies}</Empty>}
      <ul className="flex flex-col gap-4">
        {replies.map((reply) => {
          const at = happenedAt(locale, reply.createdAt, timeZone, now);
          return (
            <li
              key={reply.child?.id ?? reply.createdAt}
              className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-info-tint text-info"
                >
                  <MessageCircleIcon className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm leading-[22px] font-bold text-ink">
                    {fill(t.replyFrom, { child: reply.child?.name ?? "" })}
                  </span>
                  <span className="text-sm leading-[22px] font-medium text-ink-muted">
                    {fill(t.replyAt, { day: at.day, time: at.time })}
                  </span>
                </div>
                {reply.unread > 0 && (
                  <span className={`${CHIP} bg-danger-tint font-bold text-danger`}>
                    <span aria-hidden="true" className="size-2 rounded-full bg-danger-fill" />
                    {t.new}
                  </span>
                )}
              </div>
              <p className="leading-6 font-medium break-words text-ink">
                {reply.text || t.voiceMessage}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
