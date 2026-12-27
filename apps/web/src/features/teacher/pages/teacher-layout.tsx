import { Skeleton } from "@tibyan/ui";
import { useEffect, useId, useRef, useState } from "react";
import {
  Outlet,
  redirect,
  useLoaderData,
  useLocation,
  useMatches,
  useNavigate,
  useNavigation,
  useRevalidator,
  type LoaderFunctionArgs,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import { ParentTopBar } from "@/shared/components/parent-frame";
import { BELL_LOOK } from "@/shared/components/frame-look";
import { SidebarDrawer } from "@/shared/components/parent-sidebar";
import { NotificationsMenu } from "@/shared/components/notifications-menu";
import type { ReviewsData } from "./reviews-page";
import type { Data as SessionsData } from "./sessions-page";
import { SessionsLoading } from "@/features/teacher/components/sessions-states";
import { useRecordingDue } from "@/features/teacher/hooks/use-recording-due";
import { WAITING_SOURCES, listNotes, waitingCount } from "@/features/teacher/api/notes-api";
import { unreadReplies } from "@/features/teacher/api/teacher-dashboard-api";
import {
  TeacherPlanets,
  type TeacherPlanetPage,
} from "@/features/teacher/components/teacher-planets";
import { type ParentNotification, listNotifications } from "@/shared/api/notifications-api";
import { TeacherSidebar } from "@/shared/components/teacher-frame";
import { syncTeacherZone } from "@/features/teacher/utils/teacher-zone";
import { shouldOnboard } from "@/features/teacher/utils/onboarding";
import { useI18n } from "@/shared/i18n/locale-data";
import { areaRedirect } from "@/shared/session/area-access";
import { getSession, useSession } from "@/shared/session/session-store";
import { useTheme } from "@/shared/utils/theme";

// The teacher's frame (Figma "Teacher Dashboard"): the top bar, the teacher's sidebar, then the
// page. The same frame as the parent dashboard, with the teacher's pages in the sidebar. The bell
// opens the teacher's newest notifications in a dropdown. From any page, a group session that is over
// takes the teacher to upload its recording (use-recording-due.ts).

type LayoutData = {
  /** Recordings waiting for the teacher, for the sidebar's count (0 when they cannot be read). */
  waiting: number;
  /** Parent messages the teacher has not read, for Reserved sessions' count (0 when unknown). */
  replies: number;
  /** Unread notifications, for the bell's dot. */
  unread: number;
  /** How many times the saved time zone changed since the page opened. */
  moves: number;
};

export async function loader({ params }: LoaderFunctionArgs): Promise<LayoutData | Response> {
  const session = getSession();
  const target = areaRedirect("teacher", session);
  if (target) return redirect(`/${params.locale}/${target}`);
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  // A teacher who has never saved a profile is set up first (tibyan v2, 6 · Onboarding).
  if (await shouldOnboard(session.token)) return redirect(`/${params.locale}/teacher/onboarding`);

  const [result, replies, inbox, moves] = await Promise.all([
    listNotes(session.token, { status: "open", source: WAITING_SOURCES }),
    unreadReplies(session.token),
    listNotifications(session.token),
    syncTeacherZone(session.token),
  ]);
  return {
    waiting: result.ok ? waitingCount(result.data.open) : 0,
    replies: replies.ok ? replies.data : 0,
    unread: inbox.ok ? inbox.data.unread : 0,
    moves,
  };
}

/** Every page change reads the counts again, so a sent review leaves the sidebar's count. */
export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname;
}

export function Component() {
  const data = useLoaderData<LayoutData>();
  const recordingDuty = useRecordingDue();
  // The page was read beside the layout, so in the old time zone: read it again
  const { revalidate } = useRevalidator();
  const seenMoves = useRef(0);
  useEffect(() => {
    if (data.moves === seenMoves.current) return;
    seenMoves.current = data.moves;
    void revalidate();
  }, [data.moves, revalidate]);
  const session = useSession();
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";
  // Reserved sessions has its own loading frame (section 5); the other pages a plain placeholder.
  const loadingSessions = /\/teacher\/sessions(\/past)?$/.exec(navigation.location?.pathname ?? "");
  const name = session.status === "signed-in" ? session.name : undefined;
  const { dict, locale } = useI18n();

  const [theme, changeTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const { pathname } = useLocation();
  const matches = useMatches();

  // A new page closes the phone menu.
  useEffect(() => setMenuOpen(false), [pathname]);

  const navigate = useNavigate();

  // A notice about a session (booked, tomorrow, starting, cancelled) opens Reserved sessions.
  function openNotice(item: ParentNotification) {
    if (!item.type.startsWith("lesson_")) return false;
    void navigate(`/${locale}/teacher/sessions`);
    return true;
  }

  // Quran reviews' planets change with the page's state.
  const location = useLocation();
  const reviewsPage = /\/teacher\/reviews\/?$/.test(pathname)
    ? reviewsPlanets(matches, location.state)
    : undefined;
  const sidebar = <TeacherSidebar name={name} waiting={data.waiting} replies={data.replies} />;
  const onDashboard = /\/teacher\/dashboard\/?$/.test(pathname);
  // Reserved sessions with nothing booked or planned has the Empty frame's planets.
  const page = matches.at(-1)?.data as Partial<SessionsData> | undefined;
  const noBookings = [page?.bookings, page?.groups].every(
    (list) => list?.ok === true && list.data.length === 0,
  );
  // The pages whose design has planets behind the cards.
  const planets: TeacherPlanetPage | undefined = onDashboard
    ? "home"
    : /\/teacher\/profile\/?$/.test(pathname)
      ? "profile"
      : /\/teacher\/sessions\/?$/.test(pathname)
        ? noBookings
          ? "noSessions"
          : "sessions"
        : /\/teacher\/sessions\/past\/?$/.test(pathname)
          ? "pastSessions"
          : /\/teacher\/sessions\/details\/?$/.test(pathname)
            ? "session"
            : /\/teacher\/availability\/?$/.test(pathname)
              ? "availability"
              : undefined;

  return (
    <div
      data-theme={theme === "dark" ? "dark" : undefined}
      className="relative flex min-h-dvh flex-col overflow-clip bg-background text-ink"
    >
      <ParentTopBar
        parentName={name}
        theme={theme}
        onThemeChange={changeTheme}
        onOpenMenu={() => setMenuOpen(true)}
        menuId={menuId}
        homePath="teacher"
        bell={
          <NotificationsMenu
            unread={data.unread}
            historyPath={`/${locale}/teacher/notifications`}
            emptyBody={dict.notifications.teacherEmpty}
            onOpenItem={openNotice}
            buttonClassName={BELL_LOOK}
            bulkRead
          />
        }
      />
      <SidebarDrawer
        id={menuId}
        label={dict.teacher.menuLabel}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        homePath="teacher"
        theme={theme}
        onThemeChange={changeTheme}
      >
        {sidebar}
      </SidebarDrawer>
      {planets && <TeacherPlanets page={planets} underTopBar />}
      {reviewsPage && <TeacherPlanets page={reviewsPage} underTopBar />}
      <div className="relative z-10 flex flex-1">
        {/* TD/Sidebar: 264px, full height, border/subtle at its end. */}
        <aside className="hidden w-66 shrink-0 border-e border-line bg-surface px-4 py-6 lg:block">
          <div className="sticky top-24">{sidebar}</div>
        </aside>
        {/* Main: 32px around (48px below), 32px between blocks. */}
        <main
          aria-busy={isLoading}
          className="flex min-w-0 flex-1 flex-col gap-8 px-4 pt-6 pb-12 lg:px-8 lg:pt-8"
        >
          {isLoading ? (
            loadingSessions ? (
              <SessionsLoading tab={loadingSessions[1] ? "past" : "upcoming"} />
            ) : (
              <Skeleton className="h-64 w-full" />
            )
          ) : (
            <Outlet context={recordingDuty} />
          )}
        </main>
      </div>
    </div>
  );
}

/**
 * Quran reviews' planets: Review sent while its toast shows (the address keeps who it was for),
 * Empty when the list has nothing, else the Waiting list's.
 */
function reviewsPlanets(matches: ReturnType<typeof useMatches>, state: unknown): TeacherPlanetPage {
  if ((state as { sentFor?: string } | null)?.sentFor !== undefined) return "reviewSent";
  const data = matches.find((match) => /\/teacher\/reviews\/?$/.test(match.pathname))?.data as
    ReviewsData | undefined;
  return data?.notes.ok && data.notes.data.notes.length === 0 ? "noReviews" : "reviews";
}
