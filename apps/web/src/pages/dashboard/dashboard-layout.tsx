import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useId, useState } from "react";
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
import { LoadFailed } from "@/components/load-failed";
import { childPicture } from "@/features/children/avatars";
import { useChildPhotos } from "@/features/children/child-photos";
import { type ChildDetails, listChildDetails } from "@/features/children/children-api";
import { forgetNewAccount, isNewAccount } from "@/features/consent/new-account";
import { useFamilyConsent } from "@/features/consent/use-family-consent";
import {
  type ParentNotification,
  listNotifications,
} from "@/features/notifications/notifications-api";
import { childAge, sortByAge } from "@/features/children/child-profile";
import { CHILD_PARAM, onlyChildChanged } from "@/features/dashboard/child-address";
import {
  DashboardPlanets,
  type PlanetPage,
  planetPageFor,
} from "@/features/dashboard/dashboard-planets";
import { fillTimeZone } from "@/features/account/family-account";
import { EmptyDashboard } from "@/features/dashboard/empty-dashboard";
import {
  ParentSidebar,
  FAMILY_BELL_LOOK,
  ParentTopBar,
  type SidebarChild,
  SidebarDrawer,
} from "@/features/dashboard/parent-frame";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { areaRedirect } from "@/lib/session/area-access";
import { getSession, useSession } from "@/lib/session/session-store";
import { useTheme } from "@/lib/theme";
import { NotificationsMenu } from "../notifications-menu";
import { noticePage, noticeState } from "./notice-page";
import { LessonNoticeRow } from "./lesson-notice-row";
import { useLessonNotices } from "./use-lesson-notices";
import { ChildQrDialog } from "./child-qr-dialog";
import { ChoicePopup } from "./consent-parts";
import { type DashboardContext } from "./dashboard-context";

// The parent dashboard's frame (Figma "Parent Dashboard"): top bar, the children in the sidebar,
// then the page. Its pages get the children, the chosen child and the family's consent through the
// outlet context. The chosen child's id is in the address (`?child=`). On the first visit after
// the account is created, the consent pop-up ("tibyan v2", section 15) covers the page until the
// parent chooses, except the privacy policy opened from it, whose Back returns to it. Later it
// opens only from "Review and accept" (Osama, 14/12).

/** The frame's pages that are about the family, not a child. */
const FAMILY_PAGES = [
  "/dashboard/add-child",
  "/dashboard/parent-profile",
  "/dashboard/privacy",
  "/dashboard/report",
  "/dashboard/subscription",
];

type LayoutData = {
  children: ApiResult<ChildDetails[]>;
  /** Unread notifications, for the bell's dot (0 when they cannot be read). */
  unread: number;
};

export async function loader({ params }: LoaderFunctionArgs): Promise<LayoutData | Response> {
  const session = getSession();
  // A visitor without a session logs in first; the API checks every permission itself.
  const target = areaRedirect("family", session);
  if (target) return redirect(`/${params.locale}/${target}`);
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);

  // In the background: the page never waits for it, and a failure is tried on the next visit.
  void fillTimeZone(session.token).catch(() => undefined);
  const [result, inbox] = await Promise.all([
    listChildDetails(session.token),
    listNotifications(session.token),
  ]);
  const unread = inbox.ok ? inbox.data.unread : 0;
  if (!result.ok) return { children: result, unread };
  return { children: { ok: true, data: sortByAge(result.data) }, unread };
}

/** Choosing another child changes only `?child=`: the children and the bell are not read again. */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  return onlyChildChanged(currentUrl, nextUrl) ? false : defaultShouldRevalidate;
}

export function Component() {
  const data = useLoaderData<LayoutData>();
  const session = useSession();
  const navigation = useNavigation();
  // A page that only changes its language can stay while it loads, so what it was saying is kept
  // (Parent Profile's "Changes saved").
  const keepsPage =
    (navigation.location?.state as { keepPage?: boolean } | null)?.keepPage === true;
  const isLoading = navigation.state === "loading" && !keepsPage;
  const parentName = session.status === "signed-in" ? session.name : undefined;

  const { locale, dict } = useI18n();
  const kids = data.children.ok ? data.children.data : [];
  // The child named in the address. A page whose address names none (a link to the family's
  // pages, a Back link) keeps the child chosen last; the dashboard opens on the youngest
  // (PD/Sidebar: the first child is chosen).
  const [params, setParams] = useSearchParams();
  const named = params.get(CHILD_PARAM);
  const [lastId, setLastId] = useState(kids[0]?.id);
  const child =
    kids.find((item) => item.id === named) ?? kids.find((item) => item.id === lastId) ?? kids[0];
  if (child && child.id !== lastId) setLastId(child.id);
  const photos = useChildPhotos(kids);
  const today = new Date();
  const sidebarKids = kids.map((kid) => {
    const age = childAge(kid.dateOfBirth, today);
    const details = age === undefined ? "" : plural(locale, age, dict.dashboard.age);
    return {
      id: kid.id,
      name: kid.name,
      details,
      photo: childPicture(photos.urls.get(kid.id), kid.avatarId),
    };
  });

  const revalidator = useRevalidator();
  const reload = useCallback(() => void revalidator.revalidate(), [revalidator]);
  const consent = useFamilyConsent(kids, reload);
  // "Review and accept": the pop-up again, over the parent profile.
  const [reviewing, setReviewing] = useState(false);

  const [theme, changeTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  // A page's state with planets of its own (the weekly report's "not ready" card).
  const [planetState, setPlanets] = useState<PlanetPage>();
  const menuId = useId();
  const { pathname, state } = useLocation();
  const path = pathname.replace(/\/$/, "");
  // The privacy policy is a reading page: no sidebar, and it lays out its own column.
  const reading = path.endsWith("/dashboard/privacy");
  const fromChoice = (state as { fromChoice?: boolean } | null)?.fromChoice === true;
  const unanswered =
    consent.state.status === "ready" && consent.state.choice.state === "unanswered";
  // Only a new account is asked without pressing "Review and accept".
  const newAccount = session.status === "signed-in" && isNewAccount(session.account.userId);
  const choosing = ((unanswered && newAccount) || reviewing) && !(reading && fromChoice);

  // The address always names the chosen child, so a reload or a copied link opens on them.
  const childrenRead = data.children.ok;
  useEffect(() => {
    if (!childrenRead || (child?.id ?? null) === named) return;
    setParams(
      (current) => {
        if (child) current.set(CHILD_PARAM, child.id);
        else current.delete(CHILD_PARAM);
        return current;
      },
      { replace: true, state, preventScrollReset: true },
    );
  }, [childrenRead, child, named, setParams, state]);

  // A new page, or another child on the same page, closes the phone menu.
  useEffect(() => setMenuOpen(false), [pathname, named]);

  const [qrChild, setQrChild] = useState<SidebarChild | null>(null);

  function showQr(kid: SidebarChild) {
    setMenuOpen(false);
    setQrChild(kid);
  }

  const navigate = useNavigate();
  const lessonNotices = useLessonNotices(kids);

  // A notice opens its page for that child, as on the history page.
  function openNotice(item: ParentNotification) {
    const page = noticePage(locale, item, kids);
    if (!page) return false;
    void navigate(page, { state: noticeState(item) });
    return true;
  }

  // Another child: the same page with that child in the address, so Back returns to the one
  // before.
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
    <ParentSidebar kids={sidebarKids} selectedId={child?.id} onSelect={choose} onShowQr={showQr} />
  );
  // A family with no children sees the empty dashboard (J-01) instead of a child's pages. Adding a
  // child, the parent profile, the privacy policy, a report and the plan need no child.
  const familyPage = FAMILY_PAGES.some((page) => path.includes(page));
  const empty = kids.length === 0 && !familyPage;
  // Each page's own background planets; the empty dashboard has its own (States, section 10).
  const planetPage = data.children.ok && empty ? "empty" : (planetState ?? planetPageFor(pathname));

  return (
    // Every dashboard screen has a light and a dark version in the design.
    <div
      data-theme={theme === "dark" ? "dark" : undefined}
      className="relative flex min-h-dvh flex-col overflow-clip bg-background text-ink"
    >
      {planetPage && <DashboardPlanets page={planetPage} />}
      <ParentTopBar
        parentName={parentName}
        bell={
          <NotificationsMenu
            unread={data.unread}
            bulkRead
            counted={lessonNotices.inbox}
            historyPath="dashboard/notifications"
            onOpenItem={openNotice}
            kids={kids}
            specialRow={(item, onRead) => {
              const lesson = lessonNotices.lessons.get(item.id);
              const kid = kids.find(({ id }) => id === item.childId);
              return lesson && kid ? (
                <LessonNoticeRow
                  item={item}
                  lesson={lesson}
                  childName={kid.name}
                  now={lessonNotices.now}
                  wide
                  onRead={onRead}
                />
              ) : undefined;
            }}
            // Not over the consent choice, which comes first.
            openFor={choosing ? undefined : lessonNotices.popUp}
            buttonClassName={FAMILY_BELL_LOOK}
          />
        }
        theme={theme}
        onThemeChange={changeTheme}
        onOpenMenu={() => setMenuOpen(true)}
        menuId={menuId}
        profilePath="dashboard/parent-profile"
        familyPhone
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
          {photos.failed && <AlertBanner tone="danger">{dict.addChild.photo.notSaved}</AlertBanner>}
          {data.children.ok &&
            (isLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : empty ? (
              <EmptyDashboard />
            ) : (
              <Outlet
                context={
                  {
                    kids,
                    child,
                    consent,
                    reviewChoice: () => setReviewing(true),
                    photos,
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
      <ChoicePopup
        open={choosing}
        onAccept={async () => {
          const result = await consent.accept();
          if (result.ok) {
            forgetNewAccount();
            setReviewing(false);
          }
          return result;
        }}
        onReject={() => {
          consent.reject();
          forgetNewAccount();
          setReviewing(false);
        }}
      />
      {qrChild && <ChildQrDialog child={qrChild} open onClose={() => setQrChild(null)} />}
    </div>
  );
}
