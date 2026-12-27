import { redirect, replace, type RouteObject } from "react-router";
import { AreaShell } from "@/components/area-shell";
import { LocaleLayout } from "@/components/locale-layout";
import { LOCALE_ROUTE_ID, loadLocale } from "@/i18n/locale-data";
import { visitorLocale } from "@/i18n/visitor-locale";
import { areaRedirect, type Area } from "@/lib/session/area-access";
import { entryPage, isEntering } from "@/lib/session/entry";
import { getSession } from "@/lib/session/session-store";
import { ErrorPage } from "@/pages/error-page";
import { GlobalErrorPage } from "@/pages/global-error-page";
import { LoadingPage } from "@/pages/loading-page";
import { NotFoundPage } from "@/pages/not-found-page";

const area = (name: Area, children: RouteObject[]): RouteObject => ({
  element: <AreaShell area={name} />,
  // Runs before any page of the area loads, so a visitor without the right session never sees it.
  loader: ({ params }) => {
    const target = areaRedirect(name, getSession());
    return target ? redirect(`/${params.locale}/${target}`) : null;
  },
  children,
});

// Development-only pages: design review, and a test parent session until real sign-in exists.
// Production bundles do not contain them.
const DEV_ROUTES: RouteObject[] = import.meta.env.DEV
  ? [
      { path: "dev/ui", lazy: () => import("@/pages/dev/ui-page") },
      { path: "dev/rtl", lazy: () => import("@/pages/dev/rtl-page") },
      { path: "dev/session", lazy: () => import("@/pages/dev/session-page") },
    ]
  : [];

// `lazy` loads a screen's module when it is first opened and uses its `Component` export, so a
// visit downloads only what it shows. Screen IDs (G01, C01...) come from the UI Screens Spec.
export const routes: RouteObject[] = [
  {
    errorElement: <GlobalErrorPage />,
    HydrateFallback: LoadingPage,
    children: [
      // The loader always redirects (to the entry page, `entry.ts`); the router still expects a
      // leaf route to have a component.
      {
        index: true,
        loader: async () => {
          const page = entryPage();
          return redirect(`/${await visitorLocale()}${page ? `/${page}` : ""}`);
        },
        Component: LoadingPage,
      },
      {
        id: LOCALE_ROUTE_ID,
        path: ":locale",
        loader: loadLocale,
        Component: LocaleLayout,
        children: [
          {
            errorElement: <ErrorPage />,
            children: [
              // G01: the landing page draws its own header and footer (`bare`) and writes its own
              // title and description (`ownMeta`).
              // Opened from outside the site, it gives way to the entry page (`entry.ts`).
              {
                index: true,
                loader: ({ params }) => {
                  const page = isEntering() ? entryPage() : "";
                  return page ? redirect(`/${params.locale}/${page}`) : null;
                },
                lazy: () => import("@/pages/landing-page"),
                handle: { bare: true, ownMeta: true },
              },
              // The terms and the privacy policy: public, as the sign-up form links to them.
              {
                path: "terms",
                handle: { followsTheme: true },
                lazy: () => import("@/pages/terms-page"),
              },
              { path: "maintenance", lazy: () => import("@/pages/maintenance-page") },
              // From a product news email: the token after `#` turns the news off, signed in or not.
              { path: "stop-news", lazy: () => import("@/pages/stop-news-page") },
              // The child's side of the sign-in QR: the code after `#` signs the child in on their
              // own device, then opens their day. Public, and bare like the Child World.
              {
                path: "child-login",
                handle: { bare: true },
                lazy: () => import("@/pages/child-login-page"),
              },

              // G06 and G03: log in and sign up. One page for both paths, so switching between
              // them keeps the page and slides its card. It has its own header (`bare`). The
              // emailed code (G04) is a step of sign up, on the same page.
              // Opened from outside the site with a session kept on this device, they give way to
              // its home.
              {
                loader: ({ params, request }) => {
                  if (!isEntering() || getSession().status !== "signed-in") return null;
                  // An emailed code is for its own account, whoever is signed in on this device
                  if (/\/(set-password|recover-account)$/.test(new URL(request.url).pathname))
                    return null;
                  return redirect(`/${params.locale}/${entryPage()}`);
                },
                lazy: () => import("@/pages/auth-page"),
                handle: { bare: true },
                children: [
                  { path: "sign-in" },
                  { path: "sign-up" },
                  { path: "forgot-password" },
                  { path: "set-password" },
                  { path: "recover-account" },
                ],
              },

              // The child's PIN, between the dashboard and the child's world. Private, and bare like
              // the Child World. tibyan v2 has no profile picker: parents land on the dashboard, and
              // the picker's old address forwards there. Adding a child (O01) is part of the
              // dashboard too; its old address forwards there. The other onboarding steps (O02–O04)
              // come once their APIs exist.
              area("family", [
                {
                  path: "child-pin",
                  handle: { bare: true },
                  lazy: () => import("@/pages/child-pin-page"),
                },
                {
                  path: "profiles",
                  loader: ({ params }) => redirect(`/${params.locale}/dashboard`),
                  Component: LoadingPage,
                },
                {
                  path: "onboarding/child",
                  loader: ({ params }) => redirect(`/${params.locale}/dashboard/add-child`),
                  Component: LoadingPage,
                },
              ]),

              // P01–P03: the parent dashboard (Figma "Parent Dashboard"). Private: its frame's
              // loader checks the session. It draws its own top bar and sidebar (`bare`). The
              // child chosen in the sidebar stays in memory, not in the address. The other
              // sections come with their APIs.
              {
                path: "dashboard",
                handle: { bare: true },
                lazy: () => import("@/pages/dashboard/dashboard-layout"),
                children: [
                  {
                    // The chosen child and the tabs between the child's pages.
                    lazy: () => import("@/pages/dashboard/child-layout"),
                    children: [
                      { index: true, lazy: () => import("@/pages/dashboard/home-page") },
                      { path: "tasks", lazy: () => import("@/pages/dashboard/tasks-page") },
                      // FE-10: the child's Growth Map.
                      { path: "growth", lazy: () => import("@/pages/dashboard/growth-page") },
                      // FE-12, section 4: the child's weekly report. The week shown stays in
                      // memory, not in the address.
                      { path: "weekly", lazy: () => import("@/pages/dashboard/weekly-page") },
                      // SCR-P05, section 5: the child's Quran progress.
                      { path: "quran", lazy: () => import("@/pages/dashboard/quran-page") },
                    ],
                  },
                  { path: "profile", lazy: () => import("@/pages/dashboard/profile-page") },
                  // "tibyan v2", section 15: the parent profile, with the family's consent, and
                  // the privacy policy.
                  {
                    path: "parent-profile",
                    lazy: () => import("@/pages/dashboard/parent-profile-page"),
                  },
                  // Section 9: reporting a problem.
                  { path: "report", lazy: () => import("@/pages/dashboard/report-page") },
                  { path: "privacy", lazy: () => import("@/pages/dashboard/privacy-policy-page") },
                  { path: "add-child", lazy: () => import("@/pages/dashboard/add-child-page") },
                  // Sections 12 and 12A: the family's plan, its payments and its PayPal accounts. The
                  // plan being looked at is in the address, so it is still there after PayPal.
                  {
                    path: "subscription",
                    lazy: () => import("@/pages/dashboard/subscription/subscription-layout"),
                    children: [
                      {
                        index: true,
                        lazy: () => import("@/pages/dashboard/subscription/overview-page"),
                      },
                      {
                        path: "plans",
                        lazy: () => import("@/pages/dashboard/subscription/plans-page"),
                      },
                      {
                        path: "custom",
                        lazy: () => import("@/pages/dashboard/subscription/custom-page"),
                      },
                      {
                        path: "review",
                        lazy: () => import("@/pages/dashboard/subscription/review-page"),
                      },
                      {
                        path: "payment-methods",
                        lazy: () => import("@/pages/dashboard/subscription/methods-page"),
                      },
                      {
                        path: "paypal",
                        lazy: () => import("@/pages/dashboard/subscription/paypal-page"),
                      },
                      {
                        path: "receipts",
                        lazy: () => import("@/pages/dashboard/subscription/receipts-page"),
                      },
                      {
                        path: "cancel",
                        lazy: () => import("@/pages/dashboard/subscription/cancel-page"),
                      },
                    ],
                  },
                  // FE-09, section 14: the family's sessions, and booking a one-to-one session.
                  // The teacher shown in About stays in the history entry, not in the address.
                  { path: "sessions", lazy: () => import("@/pages/dashboard/sessions-page") },
                  {
                    path: "sessions/past",
                    lazy: () => import("@/pages/dashboard/past-sessions-page"),
                  },
                  // FE-11, section 13: the parent's inbox and the daily summaries.
                  {
                    path: "notifications",
                    lazy: () => import("@/pages/dashboard/notifications-page"),
                  },
                  {
                    path: "sessions/book",
                    lazy: () => import("@/pages/dashboard/book-session-page"),
                  },
                ],
              },

              // C01–C10: child area. Private.
              // No third-party scripts, trackers or session replay in this area (SEC-009, SEC-011).
              // The lesson journey (Figma "Child World · 6–8", section 5) fills the screen with its
              // own header (`bare`). The story it shows stays in memory, not in the address.
              area("child", [
                // C01: the child's day, in the Child World's dark scene (`bare`).
                { path: "today", handle: { bare: true }, lazy: () => import("@/pages/today-page") },
                // FE-05: a subject's placement test, before the child first opens it. Bare as well.
                {
                  path: "placement",
                  handle: { bare: true },
                  lazy: () => import("@/pages/placement-page"),
                },
                // Section 4: the child's space buddy, chosen once, before the first day. Bare.
                { path: "pet", handle: { bare: true }, lazy: () => import("@/pages/pet-page") },
                {
                  path: "lesson",
                  handle: { bare: true },
                  lazy: () => import("@/pages/lesson-page"),
                },
                // FE-01: the Quran session (section 16), from a Quran mission of the day. Bare.
                { path: "quran", handle: { bare: true }, lazy: () => import("@/pages/quran-page") },
                // FE-07: the Arabic planet (section 7), from the Space home. Bare.
                {
                  path: "arabic",
                  handle: { bare: true },
                  lazy: () => import("@/pages/arabic-page"),
                },
                // The Faith planet (section 8), from the Space home. Bare.
                { path: "faith", handle: { bare: true }, lazy: () => import("@/pages/faith-page") },
                // The Manners (Character) planet (section 13), from the Space home. Bare.
                {
                  path: "manners",
                  handle: { bare: true },
                  lazy: () => import("@/pages/manners-page"),
                },
                // The Story planet (section 11), from the Space home or a story's mission. Bare.
                { path: "story", handle: { bare: true }, lazy: () => import("@/pages/story-page") },
                // The streak celebration (section 10), once a day before the Space home. Bare.
                {
                  path: "streak",
                  handle: { bare: true },
                  lazy: () => import("@/pages/streak-page"),
                },
                // "Today's learning complete!" (section 15), once the day's plan is done. Bare.
                {
                  path: "learning-complete",
                  handle: { bare: true },
                  lazy: () => import("@/pages/learning-complete-page"),
                },
              ]),

              // The teacher's first setup (Teacher dashboard, 6 · Onboarding): its own page, with no
              // sidebar. Private: its loader checks the session and the role.
              {
                path: "teacher/onboarding",
                handle: { bare: true },
                lazy: () => import("@/pages/teacher/onboarding-page"),
              },
              // FE-08: the teacher's pages (Figma "Teacher Dashboard"). Private: its frame's loader
              // checks the session and the role. It draws its own top bar and sidebar (`bare`).
              {
                path: "teacher",
                handle: { bare: true },
                lazy: () => import("@/pages/teacher/teacher-layout"),
                children: [
                  {
                    index: true,
                    loader: ({ params }) => redirect(`/${params.locale}/teacher/dashboard`),
                    Component: LoadingPage,
                  },
                  { path: "dashboard", lazy: () => import("@/pages/teacher/dashboard-page") },
                  { path: "profile", lazy: () => import("@/pages/teacher/profile-page") },
                  { path: "availability", lazy: () => import("@/pages/teacher/availability-page") },
                  { path: "students", lazy: () => import("@/pages/teacher/students-page") },
                  // The child shown stays in the history entry, not in the address.
                  {
                    path: "students/details",
                    lazy: () => import("@/pages/teacher/student-page"),
                  },
                  { path: "sessions", lazy: () => import("@/pages/teacher/sessions-page") },
                  {
                    path: "sessions/past",
                    lazy: () => import("@/pages/teacher/past-sessions-page"),
                  },
                  // The session and the recording shown stay in the history entry, not in the
                  // address.
                  {
                    path: "sessions/details",
                    lazy: () => import("@/pages/teacher/session-detail-page"),
                  },
                  {
                    path: "sessions/group",
                    lazy: () => import("@/pages/teacher/group-session-page"),
                  },
                  { path: "reviews", lazy: () => import("@/pages/teacher/reviews-page") },
                  { path: "reviews/recording", lazy: () => import("@/pages/teacher/review-page") },
                  {
                    path: "notifications",
                    lazy: () => import("@/pages/teacher/notifications-page"),
                  },
                  { path: "report", lazy: () => import("@/pages/teacher/report-page") },
                  { path: "settings", lazy: () => import("@/pages/teacher/settings-page") },
                ],
              },

              // The content admin's workspace (tibyan v2, "content admin"), next to the platform
              // admin's console under /admin. Private like the teacher's pages: its frame's loader
              // checks the session and the role.
              {
                path: "admin",
                handle: { bare: true },
                lazy: () => import("@/pages/content-admin/content-layout"),
                children: [
                  {
                    path: "settings",
                    lazy: () => import("@/pages/content-admin/admin-profile-page"),
                  },
                  // The old Admin profile is Settings now (Mousa, 2026-12-27)
                  {
                    path: "profile",
                    loader: ({ params }) => redirect(`/${params.locale}/admin/settings`),
                  },
                  { path: "content", lazy: () => import("@/pages/content-admin/content-page") },
                  { path: "drafts", lazy: () => import("@/pages/content-admin/drafts-page") },
                  {
                    path: "in-review",
                    lazy: () => import("@/pages/content-admin/in-review-page"),
                  },
                  {
                    path: "notifications",
                    lazy: () => import("@/pages/content-admin/notifications-page"),
                  },
                  {
                    // The task's id travels in the link's state, as on the Content editor
                    path: "tasks/edit",
                    lazy: () => import("@/pages/content-admin/edit-task-page"),
                  },
                  {
                    path: "building-a-story",
                    lazy: () => import("@/pages/content-admin/building-a-story-page"),
                  },
                  {
                    path: "planets-content",
                    lazy: () => import("@/pages/content-admin/planets-content-page"),
                  },
                  {
                    path: "planets-content/new",
                    lazy: () => import("@/pages/content-admin/new-planet-page"),
                  },
                  {
                    // The lesson's id travels in the link's state, as on the Content editor
                    path: "planets-content/edit",
                    lazy: () => import("@/pages/content-admin/edit-planet-page"),
                  },
                  {
                    path: "placement",
                    lazy: () => import("@/pages/content-admin/placement-items-page"),
                  },
                  // The item's id, or a new item's kind, travels in the link's state
                  ...["placement/edit", "placement/new"].map((path) => ({
                    path,
                    lazy: () => import("@/pages/content-admin/placement-editor-page"),
                  })),
                  {
                    path: "content/new",
                    lazy: () => import("@/pages/content-admin/add-content-page"),
                  },
                  {
                    // The content's id travels in the link's state: the language is the only part of a URL
                    // that changes
                    path: "content/edit",
                    lazy: () => import("@/pages/content-admin/content-editor-page"),
                  },
                ],
              },

              {
                path: "review",
                handle: { bare: true },
                lazy: () => import("@/pages/review/review-layout"),
                children: [
                  { index: true, lazy: () => import("@/pages/review/dashboard") },
                  { path: "reports", lazy: () => import("@/pages/review/reports") },
                  { path: "queue", lazy: () => import("@/pages/review/queue") },
                  { path: "queue/detail", lazy: () => import("@/pages/review/review-detail") },
                  { path: "placement", lazy: () => import("@/pages/review/placement-queue") },
                  {
                    // The item's id travels in the link's state
                    path: "placement/detail",
                    lazy: () => import("@/pages/review/placement-detail"),
                  },
                  ...["taxonomy", "publish", "statistics"].map((path) => ({
                    path,
                    lazy: () => import("@/pages/review/operations"),
                  })),
                  { path: "notifications", lazy: () => import("@/pages/review/notifications") },
                  { path: "settings", lazy: () => import("@/pages/review/settings") },
                ],
              },
              // FE-14: the platform admin's console (Figma "Platform Admin"). Private like the
              // teacher's pages: its frame's loader checks the session and the role.
              {
                path: "admin",
                handle: { bare: true },
                lazy: () => import("@/pages/admin/admin-layout"),
                children: [
                  {
                    index: true,
                    lazy: () => import("@/pages/admin/dashboard-page"),
                  },
                  { path: "sessions", lazy: () => import("@/pages/admin/sessions-page") },
                  { path: "reports", lazy: () => import("@/pages/admin/reports-page") },
                  { path: "revenue", lazy: () => import("@/pages/admin/revenue-page") },
                  { path: "subscriptions", lazy: () => import("@/pages/admin/subscriptions-page") },
                  { path: "subscriptions/plans", lazy: () => import("@/pages/admin/plans-page") },
                  {
                    path: "subscriptions/coupons",
                    lazy: () => import("@/pages/admin/coupons-page"),
                  },
                  { path: "emails", lazy: () => import("@/pages/admin/emails-page") },
                  { path: "settings", lazy: () => import("@/pages/admin/settings-page") },
                  { path: "support-flags", lazy: () => import("@/pages/admin/support-flags-page") },
                  { path: "audit", lazy: () => import("@/pages/admin/audit-page") },
                  {
                    path: "users",
                    lazy: () => import("@/pages/admin/users-layout"),
                    children: [
                      {
                        index: true,
                        loader: ({ params }) =>
                          replace("/" + params.locale + "/admin/users/customers"),
                      },
                      { path: "customers", lazy: () => import("@/pages/admin/customers-page") },
                      { path: "staff", lazy: () => import("@/pages/admin/staff-page") },
                      { path: "assignments", lazy: () => import("@/pages/admin/assignments-page") },
                    ],
                  },
                  {
                    path: "assignments",
                    loader: ({ params }) =>
                      replace("/" + params.locale + "/admin/users/assignments"),
                  },
                ],
              },

              // Password recovery (G07) and the other staff areas are added with their tasks.

              ...DEV_ROUTES,
              { path: "*", Component: NotFoundPage },
            ],
          },
        ],
      },
    ],
  },
];
