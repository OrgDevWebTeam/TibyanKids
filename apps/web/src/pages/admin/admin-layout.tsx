import { Skeleton } from "@tibyan/ui";
import { useEffect, useId, useState } from "react";
import {
  Outlet,
  redirect,
  useLocation,
  useNavigation,
  type LoaderFunctionArgs,
} from "react-router";
import { AdminSidebar } from "@/features/dashboard/admin-frame";
import { ParentTopBar, SidebarDrawer } from "@/features/dashboard/parent-frame";
import { useI18n } from "@/i18n/locale-data";
import { areaRedirect } from "@/lib/session/area-access";
import { getSession, useSession } from "@/lib/session/session-store";
import { useTheme } from "@/lib/theme";

// The platform admin's frame (Figma "Platform Admin", section 1 · Admin shell, FE-14): the top bar
// with the console's name and the role, the admin's sidebar, then the page. The same frame as the
// teacher's pages. The bell is drawn as designed: the admin's inbox comes with its API.

export function loader({ params }: LoaderFunctionArgs): Response | null {
  const target = areaRedirect("admin", getSession());
  return target ? redirect(`/${params.locale}/${target}`) : null;
}

export function Component() {
  const session = useSession();
  const navigation = useNavigation();
  const name = session.status === "signed-in" ? session.name : undefined;
  const { dict } = useI18n();

  const [theme, changeTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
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
        notificationsPath={null}
        areaLabel={dict.admin.area}
        roleLabel={dict.admin.role}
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
        <AdminSidebar />
      </SidebarDrawer>
      <div className="flex flex-1">
        {/* Sidebar: 264px, full height, border/subtle at its end. */}
        <aside className="hidden w-66 shrink-0 border-e border-line bg-surface px-4 py-6 lg:block">
          <div className="sticky top-24">
            <AdminSidebar />
          </div>
        </aside>
        {/* Main: 32px around (48px below), 24px between blocks. */}
        <main
          aria-busy={navigation.state === "loading"}
          className="flex min-w-0 flex-1 flex-col gap-6 px-4 pt-6 pb-12 lg:px-8 lg:pt-8"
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
