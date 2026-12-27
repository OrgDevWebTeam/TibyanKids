import { Skeleton } from "@tibyan/ui";
import { useEffect, useId, useState } from "react";
import {
  Outlet,
  redirect,
  useLocation,
  useNavigation,
  type LoaderFunctionArgs,
} from "react-router";
import { AdminSidebar } from "@/features/admin/components/admin-frame";
import { BellIcon } from "@/shared/components/dashboard-icons";
import { apiRequest } from "@/shared/api/client";
import { ParentTopBar } from "@/shared/components/parent-frame";
import { BELL_LOOK } from "@/shared/components/frame-look";
import { SidebarDrawer } from "@/shared/components/parent-sidebar";
import { useI18n } from "@/shared/i18n/locale-data";
import { areaRedirect } from "@/shared/session/area-access";
import { getSession, useSession, type Session } from "@/shared/session/session-store";
import { useTheme } from "@/shared/utils/theme";

type Counts = { unread: number; openFlags: number; newReports: number };
/** How many reports, flags and requests wait. */
function useCounts(token: string, path: string) {
  const [state, setState] = useState<{ token: string; counts: Counts | null }>();
  useEffect(() => {
    if (!token) return;
    let live = true;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      const result = await apiRequest<Counts>("/api/v1/admin/shell", { token });
      pending = false;
      if (live) setState({ token, counts: result.ok ? result.data : null });
    }
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("support-flags-changed", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("support-flags-changed", refresh);
    };
  }, [path, token]);
  return state?.token === token ? state.counts : undefined;
}
/** The bell, with what waits for the admin. */
function AdminBell({ counts }: { counts: Counts | null | undefined }) {
  const { dict, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const id = useId();
  const label = dict.dashboard.parentPages.notifications;
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        className={BELL_LOOK + " relative"}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        onClick={() => setOpen(!open)}
      >
        <BellIcon />
        {!!counts?.unread && (
          <span className="absolute end-1 top-1 size-3 rounded-full border-2 border-surface bg-danger" />
        )}
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute end-0 top-full z-40 mt-2 w-48 rounded-card border border-line bg-surface p-4 text-sm shadow-lg"
        role="status"
      >
        {counts === null ? (
          dict.admin.countsError
        ) : counts ? (
          <>
            {dict.admin.unread} <strong>{counts.unread.toLocaleString(locale)}</strong>
          </>
        ) : (
          <Skeleton className="h-5 w-full" />
        )}
      </div>
    </div>
  );
}

const STAFF = ["teacher", "content_admin", "reviewer"];
/** Staff of another role on a page that tells them who may use it. */
function deniedRole(
  session: Session,
  pathname: string,
): { role: string; page: "settings" | "subscriptions" | "revenue" } | undefined {
  if (session.status !== "signed-in" || session.childLogin) return undefined;
  const page = /^\/[^/]+\/admin\/(settings|subscriptions|revenue)\/?$/.exec(pathname)?.[1];
  if (!page || !areaRedirect("admin", session)) return undefined;
  const role = session.account.roles.find((name) => STAFF.includes(name));
  return role ? { role, page: page as "settings" | "subscriptions" | "revenue" } : undefined;
}

/** Sends away everyone who is not an admin. */
export function loader({ params, request }: LoaderFunctionArgs): Response | null {
  const session = getSession();
  const target = areaRedirect("admin", session);
  return target && !deniedRole(session, new URL(request.url).pathname)
    ? redirect(`/${params.locale}/${target}`)
    : null;
}

/** The frame of the admin pages. */
export function Component() {
  const session = useSession();
  const navigation = useNavigation();
  const name = session.status === "signed-in" ? session.name : undefined;
  const { dict } = useI18n();

  const [theme, changeTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const { pathname } = useLocation();

  const counts = useCounts(
    session.status === "signed-in" && !areaRedirect("admin", session) ? session.token : "",
    pathname,
  );
  const other = deniedRole(session, pathname);
  const denied = other?.page;
  // A new page closes the phone menu.
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div
      data-theme={theme === "dark" ? "dark" : undefined}
      className="relative flex min-h-dvh flex-col overflow-clip bg-background text-ink"
    >
      <ParentTopBar
        parentName={name}
        bell={<AdminBell counts={counts} />}
        theme={theme}
        onThemeChange={changeTheme}
        onOpenMenu={() => setMenuOpen(true)}
        menuId={menuId}
        homePath="admin"
        areaLabel={dict.admin.area}
        roleLabel={
          other
            ? dict.admin.settings.role.replace(
                "{role}",
                dict.admin.audit.roles[other.role as keyof typeof dict.admin.audit.roles],
              )
            : dict.admin.role
        }
      />
      <SidebarDrawer
        id={menuId}
        label={dict.admin.menuLabel}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        homePath="admin"
        theme={theme}
        onThemeChange={changeTheme}
      >
        <AdminSidebar
          denied={denied}
          openFlags={counts?.openFlags}
          newReports={counts?.newReports}
        />
      </SidebarDrawer>
      <div className="flex flex-1">
        {/* Sidebar: 264px, full height, border/subtle at its end. */}
        <aside className="hidden w-16 shrink-0 border-e border-line bg-surface px-2 py-4 md:block lg:w-66 lg:px-4 lg:py-6">
          <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto">
            <AdminSidebar
              collapsed
              denied={denied}
              openFlags={counts?.openFlags}
              newReports={counts?.newReports}
            />
          </div>
        </aside>
        {/* Main: 32px around, 24px between blocks. */}
        <main
          aria-busy={navigation.state === "loading"}
          className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8"
        >
          {navigation.state === "loading" &&
          navigation.location.pathname.split("/")[3] !== pathname.split("/")[3] ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
