import { useEffect, useId, useState } from "react";
import {
  Link,
  Outlet,
  redirect,
  useLocation,
  useNavigate,
  useNavigation,
  useOutletContext,
  type LoaderFunctionArgs,
} from "react-router";
import { apiRequest } from "@/shared/api/client";
import { bankHealth } from "@/features/content/api/placement-items-api";
import { Skeleton } from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";
import { ParentTopBar } from "@/shared/components/parent-frame";
import { BELL_LOOK, FOCUS_RING } from "@/shared/components/frame-look";
import { SidebarDrawer } from "@/shared/components/parent-sidebar";
import {
  BellIcon,
  LayoutDashboardIcon,
  MapIcon,
  BookOpenIcon,
  ListChecksIcon,
  TriangleAlertIcon,
  ChartColumnIcon,
  TargetIcon,
  SettingsIcon,
} from "@/shared/components/dashboard-icons";
import { listNotifications, type ParentNotification } from "@/shared/api/notifications-api";
import { NotificationsMenu } from "@/shared/components/notifications-menu";
import { PageTitle } from "@/shared/components/page-title";
import { areaRedirect } from "@/shared/session/area-access";
import { getSession, useSession } from "@/shared/session/session-store";
import { useTheme } from "@/shared/utils/theme";

/** Sends away everyone who is not a reviewer. */
export function loader({ params }: LoaderFunctionArgs) {
  const target = areaRedirect("review", getSession());
  return target ? redirect("/" + params.locale + "/" + target) : null;
}

const links = [
  ["dashboard", LayoutDashboardIcon, ""],
  ["taxonomy", MapIcon, "/taxonomy"],
  ["publish", BookOpenIcon, "/publish"],
  ["review", ListChecksIcon, "/queue"],
  ["placement", TargetIcon, "/placement"],
  ["reported", TriangleAlertIcon, "/reports"],
  ["stats", ChartColumnIcon, "/statistics"],
  ["inbox", BellIcon, "/notifications"],
  // Email, password, language and theme (Mohammad, 2026-12-26)
  ["settings", SettingsIcon, "/settings"],
] as const;

/** The title of the browser's tab: the menu item of the page. */
function pageOf(pathname: string, base: string) {
  if (pathname.startsWith(base + "/placement")) return null;
  const link = links.find(([, , path]) => path && pathname.startsWith(base + path));
  return link ? link[0] : "dashboard";
}

type Counts = { review?: number; reported?: number };
/** The badges, with the placement items waiting for a review. */
type Badges = Counts & { placement?: number };
/** The menu of the review pages. */
function Sidebar({
  unread,
  counts,
  compact = false,
}: {
  unread: number;
  counts: Badges;
  compact?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const { pathname, hash, state } = useLocation();
  const base = "/" + locale + "/review";
  // Details opened from Publish is still Publish
  const from = (state as { from?: string } | null)?.from;
  return (
    <nav aria-label={t.area} className="flex flex-col gap-1">
      {!compact && (
        <h2 className="mb-3 border-b border-line px-3 pb-4 text-lg font-bold text-ink">
          {t.workspace}
        </h2>
      )}
      {links.map(([key, Icon, path]) => {
        const count =
          key === "inbox"
            ? unread
            : key === "review" || key === "reported" || key === "placement"
              ? counts[key]
              : 0;
        const selected =
          from === "publish" && pathname.startsWith(base + "/queue/")
            ? key === "publish"
            : pathname + hash === base + path || (!!path && pathname.startsWith(base + path + "/"));
        const body = (
          <>
            <Icon className="size-5 shrink-0" />
            <span className={compact ? "sr-only" : undefined}>{t[key]}</span>
            {!!count && (
              <span
                className={
                  (compact ? "absolute end-0 top-0 " : "ms-auto ") +
                  "rounded-full bg-danger px-1.5 text-xs text-white"
                }
              >
                {count.toLocaleString(locale)}
              </span>
            )}
          </>
        );
        const row =
          "relative flex min-h-14 items-center gap-3 rounded-control px-3 text-start font-medium " +
          FOCUS_RING;
        return (
          <Link
            key={key}
            title={t[key]}
            to={base + path}
            aria-current={selected ? "page" : undefined}
            className={
              row +
              (selected
                ? " bg-secondary font-bold text-on-secondary"
                : " text-ink hover:bg-surface-muted")
            }
          >
            {body}
          </Link>
        );
      })}
    </nav>
  );
}

/** What the notice's page needs to open the item. */
export function noticeState(item: ParentNotification) {
  if (!item.contentId || !/^[a-f0-9]{24}$/i.test(item.contentId)) return undefined;
  return noticePath(item) === "/reports"
    ? { filters: "contentId=" + item.contentId }
    : { id: item.contentId };
}
/** The page a notice opens. */
export function noticePath(item: ParentNotification) {
  switch (item.type) {
    case "content_review_requested":
    case "content_review_comment":
    case "content_approval_undone":
      return item.contentId && /^[a-f0-9]{24}$/i.test(item.contentId) ? "/queue/detail" : "/queue";
    case "content_reported":
    case "report_resolved":
      return "/reports";
    case "content_approved":
    case "content_published":
      return "/publish";
    default:
      return "/notifications";
  }
}
export type ReviewContext = {
  name: string | undefined;
  setCounts: (value: Counts) => void;
  token: string;
  unread: number;
  version: number;
  refresh: () => void;
  lastId?: string;
};
/** What the frame shares with the review pages. */
export const useReview = () => useOutletContext<ReviewContext>();

/** The review pages, for reviewers only. */
export function Component() {
  const session = useSession();
  if (session.status !== "signed-in" || areaRedirect("review", session)) return null;
  return <Console key={session.account.userId} token={session.token} name={session.name} />;
}
/** The frame of the review pages. */
function Console({ token, name }: { token: string; name: string | undefined }) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const [theme, changeTheme] = useTheme();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const nav = useNavigation();
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((value) => value + 1);
  const [inbox, setInbox] = useState<{ unread: number; lastId?: string }>({ unread: 0 });
  useEffect(() => setOpen(false), [pathname, hash]);
  const page = pageOf(pathname, "/" + locale + "/review");
  useEffect(() => {
    let current = true;
    async function update() {
      const result = await listNotifications(token);
      if (current && result.ok) {
        const latest = result.data.notifications[0];
        setInbox({ unread: result.data.unread, ...(latest ? { lastId: latest.id } : {}) });
      }
    }
    void update();
    window.addEventListener("focus", update);
    return () => {
      current = false;
      window.removeEventListener("focus", update);
    };
  }, [token, version, pathname]);
  const [counts, setCounts] = useState<Counts>({});
  useEffect(() => {
    if (pathname === "/" + locale + "/review") return;
    let live = true;
    void apiRequest<{ badges: Counts }>("/api/v1/content/review-dashboard", { token }).then((r) => {
      if (live && r.ok) setCounts(r.data.badges);
    });
    return () => {
      live = false;
    };
  }, [pathname, token, version, locale]);
  // The placement items in review, from the bank's counts (docs/contracts/placement-items.md)
  const [placement, setPlacement] = useState<number>();
  useEffect(() => {
    let live = true;
    void bankHealth(token).then((r) => {
      if (live && r.ok) setPlacement(r.data.counts.in_review);
    });
    return () => {
      live = false;
    };
  }, [pathname, token, version]);
  const badges: Badges = { ...counts, placement };
  const sidebar = <Sidebar counts={badges} unread={inbox.unread} />;
  const context: ReviewContext = { name, setCounts, token, ...inbox, version, refresh };
  return (
    <div
      data-theme={theme === "dark" ? "dark" : undefined}
      className="relative flex min-h-dvh flex-col overflow-clip bg-background text-ink"
    >
      <ParentTopBar
        parentName={name}
        theme={theme}
        onThemeChange={changeTheme}
        onOpenMenu={() => setOpen(true)}
        menuId={menuId}
        homePath="review"
        areaLabel={t.area}
        roleLabel={t.role}
        bell={
          <NotificationsMenu
            bulkRead
            buttonClassName={BELL_LOOK}
            counted={inbox}
            historyPath="review/notifications"
            emptyBody={t.empty}
            onRead={refresh}
            onOpenItem={(item) => {
              void navigate("/" + locale + "/review" + noticePath(item), {
                state: noticeState(item),
              });
              return true;
            }}
          />
        }
      />
      <SidebarDrawer
        id={menuId}
        label={t.area}
        open={open}
        onClose={() => setOpen(false)}
        homePath="review"
        theme={theme}
        onThemeChange={changeTheme}
      >
        {sidebar}
      </SidebarDrawer>
      <div className="flex flex-1">
        <aside className="hidden w-16 shrink-0 bg-surface px-2 py-4 md:block lg:hidden">
          <Sidebar compact counts={badges} unread={inbox.unread} />
        </aside>
        <aside className="hidden w-66 shrink-0 border-e border-line bg-surface px-4 py-6 lg:block">
          <div className="sticky top-24">{sidebar}</div>
        </aside>
        <main className="mx-auto flex w-full max-w-[1480px] min-w-0 flex-col gap-6 px-4 py-6 sm:px-6 lg:p-8">
          {page && <PageTitle title={t[page]} />}
          {nav.state === "loading" && nav.location.pathname !== pathname ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Outlet context={context} />
          )}
        </main>
      </div>
    </div>
  );
}
