import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  Outlet,
  redirect,
  useLoaderData,
  useLocation,
  useNavigate,
  useNavigation,
  useRevalidator,
  useSearchParams,
  type LoaderFunctionArgs,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { childPicture } from "@/shared/utils/avatars";
import { useChildPhotos } from "@/shared/utils/child-photos";
import { listChildDetails } from "@/shared/api/children-api";
import { syncFamilyZone } from "@/shared/utils/family-account";
import { useFamilyConsent } from "@/features/parent/hooks/use-family-consent";
import { type ParentNotification, listNotifications } from "@/shared/api/notifications-api";
import { childAge, sortByAge } from "@/features/parent/utils/child-profile";
import { CHILD_PARAM, childPage, onlyChildChanged } from "@/shared/utils/child-address";
import {
  DashboardPlanets,
  type PlanetPage,
  planetPageFor,
} from "@/shared/components/dashboard-planets";
import { EmptyDashboard } from "@/features/parent/components/empty-dashboard";
import {
  ParentSidebar,
  type SidebarChild,
  SidebarDrawer,
} from "@/shared/components/parent-sidebar";
import { getFamilyPlan, isFree, openChildren, useFamilyPlan } from "@/shared/utils/family-plan";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { areaRedirect } from "@/shared/session/area-access";
import { getSession, useSession } from "@/shared/session/session-store";
import { useTheme } from "@/shared/utils/theme";
import { noticePage, noticeState } from "@/features/parent/utils/notice-page";
import { useLessonNotices } from "@/features/parent/hooks/use-lesson-notices";
import { ChildQrDialog } from "@/features/parent/components/child-qr-dialog";
import type { DashboardContext } from "@/features/parent/utils/dashboard-context";
import { DashboardTop, type LayoutData } from "@/features/parent/components/dashboard-top";
import { OfferBar, OfferButton } from "@/features/parent/components/plan-offer";
import { usePlanOffer } from "@/features/parent/hooks/use-plan-offer";

// The parent dashboard's frame: top bar, the children in the sidebar, then the page.

const ADD_CHILD = "/dashboard/add-child";

/** The frame's pages that are about the family, not a child. */
const FAMILY_PAGES = [
  ADD_CHILD,
  "/dashboard/notifications",
  "/dashboard/parent-profile",
  "/dashboard/privacy",
  "/dashboard/report",
  "/dashboard/sessions",
  "/dashboard/subscription",
];

/** Sends away everyone who is not a parent, and reads the family. */
export async function loader({ params }: LoaderFunctionArgs): Promise<LayoutData | Response> {
  const session = getSession();
  // A visitor without a session logs in first; the API checks every permission itself.
  const target = areaRedirect("family", session);
  if (target) return redirect(`/${params.locale}/${target}`);
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);

  const [result, inbox, allowed] = await Promise.all([
    listChildDetails(session.token),
    listNotifications(session.token),
    getFamilyPlan(session.token),
    // Before the pages read their lessons, so the times are already the family's
    syncFamilyZone(session.token),
  ]);
  const unread = inbox.ok ? inbox.data.unread : 0;
  const rest = { unread, ...(allowed.ok ? { plan: allowed.data } : {}) };
  if (!result.ok) return { children: result, ...rest };
  return { children: { ok: true, data: sortByAge(result.data) }, ...rest };
}

/** Whether the address is the page that adds a child. */
const isAddChild = ({ pathname }: URL) => pathname.replace(/\/$/, "").endsWith(ADD_CHILD);

/** Choosing another child changes only `?child=`: the children and the bell are not read again. */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  // Leaving that page, the family can have a new child
  if (isAddChild(currentUrl) && !isAddChild(nextUrl)) return true;
  return onlyChildChanged(currentUrl, nextUrl) ? false : defaultShouldRevalidate;
}

/** The frame of the parent's pages. */
export function Component() {
  const data = useLoaderData<LayoutData>();
  const session = useSession();
  const navigation = useNavigation();
  // A page that only changes its language can stay while it loads, so what it was saying is kept.
  const keepsPage =
    (navigation.location?.state as { keepPage?: boolean } | null)?.keepPage === true;
  const isLoading = navigation.state === "loading" && !keepsPage;
  const parentName = session.status === "signed-in" ? session.name : undefined;

  const { locale, dict } = useI18n();
  const allKids = useMemo(() => (data.children.ok ? data.children.data : []), [data.children]);
  const plan = useFamilyPlan(data.plan);
  // A child the plan has no place for only shows in the sidebar, locked
  const kids = useMemo(() => openChildren(allKids, plan), [allKids, plan]);
  // The child named in the address, or the one chosen last; the dashboard opens on the youngest.
  const [params, setParams] = useSearchParams();
  const named = params.get(CHILD_PARAM);
  const [lastId, setLastId] = useState(kids[0]?.id);
  const child =
    kids.find((item) => item.id === named) ?? kids.find((item) => item.id === lastId) ?? kids[0];
  if (child && child.id !== lastId) setLastId(child.id);
  const photos = useChildPhotos(allKids);
  const today = new Date();
  const sidebarKids = allKids.map((kid) => {
    const age = childAge(kid.dateOfBirth, today);
    const details = age === undefined ? "" : plural(locale, age, dict.dashboard.age);
    return {
      id: kid.id,
      name: kid.name,
      details,
      photo: childPicture(photos.urls.get(kid.id), kid.avatarId),
      locked: !kids.includes(kid),
    };
  });

  const revalidator = useRevalidator();
  const reload = useCallback(() => void revalidator.revalidate(), [revalidator]);
  const consent = useFamilyConsent(allKids, reload);

  const [theme, changeTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  // A page's state with planets of its own (the weekly report's "not ready" card).
  const [planetState, setPlanets] = useState<PlanetPage>();
  const menuId = useId();
  const { pathname, state } = useLocation();
  const path = pathname.replace(/\/$/, "");
  // The terms are a reading page: no sidebar, and it lays out its own column.
  const reading = path.endsWith("/dashboard/privacy");

  const navigate = useNavigate();
  // The plan has no place for another child: the dashboard has the way to a bigger one.
  const noPlace = plan?.canAddChild === false && path.endsWith(ADD_CHILD);

  // The address always names the chosen child, so a reload or a copied link opens on them.
  const childrenRead = data.children.ok;
  const home = child ? childPage(locale, "", child.id) : `/${locale}/dashboard`;
  useEffect(() => {
    if (!childrenRead) return;
    // Here and not on that page: two changes of the address at once, and only the last one counts
    if (noPlace) return void navigate(home, { replace: true });
    if ((child?.id ?? null) === named) return;
    setParams(
      (current) => {
        if (child) current.set(CHILD_PARAM, child.id);
        else current.delete(CHILD_PARAM);
        return current;
      },
      { replace: true, state, preventScrollReset: true },
    );
  }, [childrenRead, child, named, setParams, state, noPlace, home, navigate]);

  // A new page, or another child on the same page, closes the phone menu.
  useEffect(() => setMenuOpen(false), [pathname, named]);

  const [qrChild, setQrChild] = useState<SidebarChild | null>(null);

  function showQr(kid: SidebarChild) {
    setMenuOpen(false);
    setQrChild(kid);
  }

  // For a family that knows the app: it has a child. The plans' own pages need no way to them.
  const offer = usePlanOffer(plan, kids.length > 0 && !path.includes("/dashboard/subscription"));
  const { saving } = offer;

  const lessonNotices = useLessonNotices(kids);

  // A notice opens its page for that child, as on the history page.
  function openNotice(item: ParentNotification) {
    const page = noticePage(locale, item, kids);
    if (!page) return false;
    void navigate(page, { state: noticeState(item) });
    return true;
  }

  // Another child: the same page with that child in the address, so Back returns to the one before.
  function choose(childId: string) {
    setMenuOpen(false);
    setParams(
      (current) => {
        current.set(CHILD_PARAM, childId);
        return current;
      },
      { state, preventScrollReset: true },
    );
  }

  const sidebar = data.children.ok && (
    <ParentSidebar
      kids={sidebarKids}
      selectedId={child?.id}
      onSelect={choose}
      onShowQr={showQr}
      subscribe={
        plan && !plan.canAddChild
          ? dict.planLimit[isFree(plan) ? "subscribeChild" : "upgradeChild"]
          : undefined
      }
    />
  );
  // A family with no children sees the empty dashboard (J-01) instead of a child's pages.
  const familyPage = FAMILY_PAGES.some((page) => path.includes(page));
  const empty = kids.length === 0 && !familyPage;
  // Each page's own background planets; the empty dashboard has its own (States, section 10).
  const planetPage = data.children.ok && empty ? "empty" : (planetState ?? planetPageFor(pathname));

  return (
    // Every dashboard screen has a light and a dark version in the design.
    <div
      data-theme={theme === "dark" ? "dark" : undefined}
      className="flex min-h-dvh flex-col bg-background text-ink"
    >
      {saving !== undefined && !offer.closed && <OfferBar saving={saving} onClose={offer.close} />}
      {/* The planets keep their places in the page, with or without the bar above it. */}
      <div className="relative flex flex-1 flex-col overflow-clip">
        {planetPage && <DashboardPlanets page={planetPage} />}
        <DashboardTop
          parentName={parentName}
          data={data}
          lessonNotices={lessonNotices}
          openNotice={openNotice}
          kids={kids}
          theme={theme}
          changeTheme={changeTheme}
          setMenuOpen={setMenuOpen}
          menuId={menuId}
          offer={saving !== undefined && <OfferButton free={offer.free} saving={saving} />}
        />
        <SidebarDrawer
          id={menuId}
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          theme={theme}
          onThemeChange={changeTheme}
        >
          {sidebar}
        </SidebarDrawer>
        {/* Above the planets, so they show only between the cards (Osama, 15/12). */}
        <div className="relative z-10 flex flex-1">
          {/* PD/Sidebar: 264px, full height, border/subtle at its end. */}
          {sidebar && !reading && (
            <aside className="hidden w-66 shrink-0 border-e border-line bg-surface px-4 py-6 lg:block">
              <div className="sticky top-24">{sidebar}</div>
            </aside>
          )}
          {/* Main: 32px around (48px below), 32px between blocks. */}
          <main
            aria-busy={isLoading}
            className={
              reading
                ? "flex min-w-0 flex-1 flex-col"
                : "flex min-w-0 flex-1 flex-col gap-8 px-4 pt-6 pb-12 lg:px-8 lg:pt-8"
            }
          >
            {!data.children.ok && <LoadFailed />}
            {photos.failed && (
              <AlertBanner tone="danger">{dict.addChild.photo.notSaved}</AlertBanner>
            )}
            {data.children.ok &&
              (isLoading || noPlace ? (
                <Skeleton className="h-64 w-full" />
              ) : empty ? (
                <EmptyDashboard />
              ) : (
                <Outlet
                  context={
                    {
                      kids,
                      allKids,
                      child,
                      consent,
                      photos,
                      plan,
                      openChildren: () => setMenuOpen(true),
                      menuId,
                      setPlanets,
                      lessonNotices,
                    } satisfies DashboardContext
                  }
                />
              ))}
          </main>
        </div>
        {qrChild && <ChildQrDialog child={qrChild} open onClose={() => setQrChild(null)} />}
      </div>
    </div>
  );
}
