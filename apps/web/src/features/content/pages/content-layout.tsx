import { Skeleton } from "@tibyan/ui";
import { useEffect, useId, useState } from "react";
import {
  Outlet,
  redirect,
  useLoaderData,
  useLocation,
  useNavigation,
  useOutletContext,
  type LoaderFunctionArgs,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import { ContentSidebar } from "@/features/content/components/content-frame";
import { ParentTopBar } from "@/shared/components/parent-frame";
import { BELL_LOOK } from "@/shared/components/frame-look";
import { SidebarDrawer } from "@/shared/components/parent-sidebar";
import { listNotifications } from "@/shared/api/notifications-api";
import { NotificationsMenu } from "@/shared/components/notifications-menu";
import { useI18n } from "@/shared/i18n/locale-data";
import { areaRedirect } from "@/shared/session/area-access";
import { getSession, useSession } from "@/shared/session/session-store";
import { useTheme } from "@/shared/utils/theme";

// The content admin's frame (tibyan v2, "content admin": the top bar and sidebar of every frame,
// "Notifications dropdown" and "Navigation drawer open"): the top bar with "Child World · Admin"
// and the role, the workspace's sidebar, then the page. The same frame as the platform admin's
// pages. The bell opens the content admin's newest notices (approved, sent back, live, reported).
// The logo leads to /admin, which opens the content admin's workspace.

type LayoutData = {
  /** Unread notifications, for the bell's dot (0 when they cannot be read). */
  unread: number;
};

/** Sends away everyone who is not a content admin, and reads the counts. */
export async function loader({ params }: LoaderFunctionArgs): Promise<LayoutData | Response> {
  const session = getSession();
  const target = areaRedirect("content", session);
  if (target) return redirect(`/${params.locale}/${target}`);
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const inbox = await listNotifications(session.token);
  return { unread: inbox.ok ? inbox.data.unread : 0 };
}

/**
 * What the pages share with the frame: Notifications gives the bell the count it read, and learns
 * when the bell marked notices read.
 */
type ContentOutlet = {
  setCounted: (counted: { unread: number }) => void;
  /** Goes up each time the bell marks something read. */
  bellRead: number;
};

/** What the frame shares with its pages. */
export function useContentFrame(): ContentOutlet {
  return useOutletContext<ContentOutlet>();
}

/** Every page change reads the unread count again. */
export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname;
}

/** The frame of the content pages. */
export function Component() {
  const data = useLoaderData<LayoutData>();
  const session = useSession();
  const navigation = useNavigation();
  const name = session.status === "signed-in" ? session.name : undefined;
  const { dict } = useI18n();
  const t = dict.contentAdmin;

  const [theme, changeTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [counted, setCounted] = useState<{ unread: number }>();
  const [bellRead, setBellRead] = useState(0);
  const menuId = useId();
  const { pathname } = useLocation();

  // A new page closes the phone menu.
  useEffect(() => setMenuOpen(false), [pathname]);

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
        homePath="admin"
        areaLabel={t.area}
        areaLabelShort={t.areaShort}
        roleLabel={t.role}
        bell={
          <NotificationsMenu
            unread={data.unread}
            counted={counted}
            onRead={() => setBellRead((n) => n + 1)}
            historyPath="admin/notifications"
            emptyBody={dict.notifications.childEmpty}
            buttonClassName={BELL_LOOK}
            bulkRead
          />
        }
      />
      <SidebarDrawer
        id={menuId}
        label={t.menuLabel}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        homePath="admin"
        theme={theme}
        onThemeChange={changeTheme}
      >
        <ContentSidebar inDrawer />
      </SidebarDrawer>
      <div className="flex flex-1">
        {/* Sidebar: 264px, full height, border/subtle at its end; an 88px rail on tablets. */}
        <aside className="hidden w-22 shrink-0 border-e border-line bg-surface px-4 py-6 md:block xl:w-66">
          <div className="sticky top-24">
            <ContentSidebar />
          </div>
        </aside>
        {/* Main: 32px around (48px below), 24px between blocks. */}
        <main
          aria-busy={navigation.state === "loading"}
          className="flex min-w-0 flex-1 flex-col gap-6 px-4 pt-6 pb-12 md:px-6 lg:px-8 lg:pt-8"
        >
          {navigation.state === "loading" &&
          navigation.location.pathname.split("/")[3] !== pathname.split("/")[3] ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Outlet context={{ setCounted, bellRead } satisfies ContentOutlet} />
          )}
        </main>
      </div>
    </div>
  );
}
