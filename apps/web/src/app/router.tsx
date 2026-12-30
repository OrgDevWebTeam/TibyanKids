import { redirect, replace, type RouteObject } from "react-router";
import { AreaShell } from "@/app/components/area-shell";
import { LocaleLayout } from "@/app/components/locale-layout";
import { LOCALE_ROUTE_ID, loadLocale } from "@/shared/i18n/locale-data";
import { visitorLocale } from "@/shared/i18n/visitor-locale";
import { areaRedirect, type Area } from "@/shared/session/area-access";
import { entryPage, isEntering } from "@/shared/session/entry";
import { getSession } from "@/shared/session/session-store";
import { ErrorPage } from "@/app/components/error-page";
import { GlobalErrorPage } from "@/app/components/global-error-page";
import { LoadingPage } from "@/app/components/loading-page";
import { NotFoundPage } from "@/app/components/not-found-page";

/** The routes of one area, behind its check of who may enter. */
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
const DEV_ROUTES: RouteObject[] = import.meta.env.DEV
  ? [
      { path: "dev/ui", lazy: () => import("@/app/dev/ui-page") },
      { path: "dev/rtl", lazy: () => import("@/app/dev/rtl-page") },
      { path: "dev/session", lazy: () => import("@/app/dev/session-page") },
    ]
  : [];

// `lazy` loads a screen's code when it is first opened, so a visit downloads only what it shows.
export const routes: RouteObject[] = [
  {
    errorElement: <GlobalErrorPage />,
    HydrateFallback: LoadingPage,
    children: [
      // The loader always redirects; the router still expects a leaf route to have a component.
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
              // G01: the landing page draws its own header and footer and writes its own title and description.
              {
                index: true,
                loader: ({ params }) => {
                  const page = isEntering() ? entryPage() : "";
                  return page ? redirect(`/${params.locale}/${page}`) : null;
                },
                lazy: () => import("@/features/landing/pages/landing-page"),
                handle: { bare: true, ownMeta: true },
              },
              // The terms and the privacy policy: public, as the sign-up form links to them.
              {
                path: "terms",
                handle: { followsTheme: true },
                lazy: () => import("@/features/sign-in/pages/terms-page"),
              },
              { path: "maintenance", lazy: () => import("@/app/pages/maintenance-page") },
              // From a product news email: the token after `#` turns the news off, signed in or not.
              { path: "stop-news", lazy: () => import("@/app/pages/stop-news-page") },
              // The child's side of the sign-in QR: the code after `#` signs the child in on their own device.
              {
                path: "child-login",
                handle: { bare: true },
                lazy: () => import("@/features/sign-in/pages/child-login-page"),
              },

              // G06 and G03: log in and sign up are one page, so switching slides its card.
              {
                loader: ({ params, request }) => {
                  // Signed in, on the first page or by Back: their own home, never the form again
                  // (2026-12-30)
                  if (getSession().status !== "signed-in") return null;
                  // An emailed code is for its own account, whoever is signed in on this device, and a
                  // parent with Google only sets a password through Forgot password
                  if (!/\/(sign-in|sign-up)$/.test(new URL(request.url).pathname)) return null;
                  return redirect(`/${params.locale}/${entryPage()}`);
                },
                lazy: () => import("@/features/sign-in/pages/auth-page"),
                handle: { bare: true },
                children: [
                  { path: "sign-in" },
                  { path: "sign-up" },
                  { path: "forgot-password" },
                  { path: "set-password" },
                  { path: "recover-account" },
                ],
              },

              // The child's PIN, before the child's world.
              area("child-pin", [
                {
                  path: "child-pin",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/child-pin-page"),
                },
              ]),
              // The old picker and add-child addresses forward.
              area("family", [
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

              // P01–P03: the parent dashboard. Private: its frame's loader checks the session.
              {
                path: "dashboard",
                handle: { bare: true },
                lazy: () => import("@/features/parent/pages/dashboard-layout"),
                children: [
                  {
                    // The chosen child and the tabs between the child's pages.
                    lazy: () => import("@/features/parent/pages/child-layout"),
                    children: [
                      { index: true, lazy: () => import("@/features/parent/pages/home-page") },
                      { path: "tasks", lazy: () => import("@/features/parent/pages/tasks-page") },
                      // FE-10: the child's Growth Map.
                      { path: "growth", lazy: () => import("@/features/parent/pages/growth-page") },
                      // FE-12, section 4: the child's weekly report. The week shown stays in memory, not in the address.
                      { path: "weekly", lazy: () => import("@/features/parent/pages/weekly-page") },
                      // SCR-P05, section 5: the child's Quran progress.
                      { path: "quran", lazy: () => import("@/features/parent/pages/quran-page") },
                    ],
                  },
                  { path: "profile", lazy: () => import("@/features/parent/pages/profile-page") },
                  // "tibyan v2", section 15: the parent profile, with the family's consent, and the privacy policy.
                  {
                    path: "parent-profile",
                    lazy: () => import("@/features/parent/pages/parent-profile-page"),
                  },
                  // Section 9: reporting a problem.
                  { path: "report", lazy: () => import("@/features/parent/pages/report-page") },
                  {
                    path: "privacy",
                    lazy: () => import("@/features/parent/pages/privacy-policy-page"),
                  },
                  {
                    path: "add-child",
                    lazy: () => import("@/features/parent/pages/add-child-page"),
                  },
                  // Sections 12 and 12A: the family's plan, its payments and its PayPal accounts.
                  {
                    path: "subscription",
                    lazy: () => import("@/features/parent/pages/subscription-layout"),
                    children: [
                      {
                        index: true,
                        lazy: () => import("@/features/parent/pages/overview-page"),
                      },
                      {
                        path: "plans",
                        lazy: () => import("@/features/parent/pages/plans-page"),
                      },
                      {
                        path: "custom",
                        lazy: () => import("@/features/parent/pages/custom-page"),
                      },
                      {
                        path: "review",
                        lazy: () => import("@/features/parent/pages/review-page"),
                      },
                      {
                        path: "payment-methods",
                        lazy: () => import("@/features/parent/pages/methods-page"),
                      },
                      {
                        path: "paypal",
                        lazy: () => import("@/features/parent/pages/paypal-page"),
                      },
                      {
                        path: "receipts",
                        lazy: () => import("@/features/parent/pages/receipts-page"),
                      },
                      {
                        path: "cancel",
                        lazy: () => import("@/features/parent/pages/cancel-page"),
                      },
                    ],
                  },
                  // FE-09, section 14: the family's sessions, and booking a one-to-one session.
                  { path: "sessions", lazy: () => import("@/features/parent/pages/sessions-page") },
                  {
                    path: "sessions/past",
                    lazy: () => import("@/features/parent/pages/past-sessions-page"),
                  },
                  // FE-11, section 13: the parent's inbox and the daily summaries.
                  {
                    path: "notifications",
                    lazy: () => import("@/features/parent/pages/notifications-page"),
                  },
                  {
                    path: "sessions/book",
                    lazy: () => import("@/features/parent/pages/book-session-page"),
                  },
                ],
              },

              // C01–C10: the child area. No third-party scripts, trackers or session replay (SEC-009, SEC-011).
              area("child", [
                // C01: the child's day, in the Child World's dark scene (`bare`).
                {
                  path: "today",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/today-page"),
                },
                // FE-05: a subject's placement test, before the child first opens it. Bare as well.
                {
                  path: "placement",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/placement-page"),
                },
                // Section 4: the child's space buddy, chosen once, before the first day. Bare.
                {
                  path: "pet",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/pet-page"),
                },
                {
                  path: "lesson",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/lesson-page"),
                },
                // FE-01: the Quran session (section 16), from a Quran mission of the day. Bare.
                {
                  path: "quran",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/quran-page"),
                },
                // FE-07: the Arabic planet (section 7), from the Space home. Bare.
                {
                  path: "arabic",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/arabic-page"),
                },
                // The Faith planet (section 8), from the Space home. Bare.
                {
                  path: "faith",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/faith-page"),
                },
                // The Manners (Character) planet (section 13), from the Space home. Bare.
                {
                  path: "manners",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/manners-page"),
                },
                // The Story planet (section 11), from the Space home or a story's mission. Bare.
                {
                  path: "story",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/story-page"),
                },
                // The streak celebration (section 10), once a day before the Space home. Bare.
                {
                  path: "streak",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/streak-page"),
                },
                // "Today's learning complete!" (section 15), once the day's plan is done. Bare.
                {
                  path: "learning-complete",
                  handle: { bare: true },
                  lazy: () => import("@/features/child/pages/learning-complete-page"),
                },
              ]),

              // The teacher's first setup (Teacher dashboard, 6 · Onboarding): its own page, with no sidebar.
              {
                path: "teacher/onboarding",
                handle: { bare: true },
                lazy: () => import("@/features/teacher/pages/onboarding-page"),
              },
              // FE-08: the teacher's pages (Figma "Teacher Dashboard").
              {
                path: "teacher",
                handle: { bare: true },
                lazy: () => import("@/features/teacher/pages/teacher-layout"),
                children: [
                  {
                    index: true,
                    loader: ({ params }) => redirect(`/${params.locale}/teacher/dashboard`),
                    Component: LoadingPage,
                  },
                  {
                    path: "dashboard",
                    lazy: () => import("@/features/teacher/pages/dashboard-page"),
                  },
                  { path: "profile", lazy: () => import("@/features/teacher/pages/profile-page") },
                  {
                    path: "availability",
                    lazy: () => import("@/features/teacher/pages/availability-page"),
                  },
                  {
                    path: "students",
                    lazy: () => import("@/features/teacher/pages/students-page"),
                  },
                  // The child shown stays in the history entry, not in the address.
                  {
                    path: "students/details",
                    lazy: () => import("@/features/teacher/pages/student-page"),
                  },
                  {
                    path: "sessions",
                    lazy: () => import("@/features/teacher/pages/sessions-page"),
                  },
                  {
                    path: "sessions/past",
                    lazy: () => import("@/features/teacher/pages/past-sessions-page"),
                  },
                  // The session and the recording shown stay in the history entry, not in the address.
                  {
                    path: "sessions/details",
                    lazy: () => import("@/features/teacher/pages/session-detail-page"),
                  },
                  {
                    path: "sessions/group",
                    lazy: () => import("@/features/teacher/pages/group-session-page"),
                  },
                  { path: "reviews", lazy: () => import("@/features/teacher/pages/reviews-page") },
                  {
                    path: "reviews/recording",
                    lazy: () => import("@/features/teacher/pages/review-page"),
                  },
                  {
                    path: "notifications",
                    lazy: () => import("@/features/teacher/pages/notifications-page"),
                  },
                  { path: "report", lazy: () => import("@/features/teacher/pages/report-page") },
                  {
                    path: "settings",
                    lazy: () => import("@/features/teacher/pages/settings-page"),
                  },
                ],
              },

              // The content admin's workspace, next to the platform admin's console under /admin.
              {
                path: "admin",
                handle: { bare: true },
                lazy: () => import("@/features/content/pages/content-layout"),
                children: [
                  // The content admin's Settings. Not "settings": that is the platform admin's page below.
                  {
                    path: "profile",
                    lazy: () => import("@/features/content/pages/admin-profile-page"),
                  },
                  { path: "content", lazy: () => import("@/features/content/pages/content-page") },
                  { path: "drafts", lazy: () => import("@/features/content/pages/drafts-page") },
                  {
                    path: "in-review",
                    lazy: () => import("@/features/content/pages/in-review-page"),
                  },
                  {
                    path: "notifications",
                    lazy: () => import("@/features/content/pages/notifications-page"),
                  },
                  {
                    // The task's id travels in the link's state, as on the Content editor
                    path: "tasks/edit",
                    lazy: () => import("@/features/content/pages/edit-task-page"),
                  },
                  {
                    path: "building-a-story",
                    lazy: () => import("@/features/content/pages/building-a-story-page"),
                  },
                  {
                    path: "planets-content",
                    lazy: () => import("@/features/content/pages/planets-content-page"),
                  },
                  {
                    path: "planets-content/new",
                    lazy: () => import("@/features/content/pages/new-planet-page"),
                  },
                  {
                    // The lesson's id travels in the link's state, as on the Content editor
                    path: "planets-content/edit",
                    lazy: () => import("@/features/content/pages/edit-planet-page"),
                  },
                  {
                    path: "placement",
                    lazy: () => import("@/features/content/pages/placement-items-page"),
                  },
                  // The item's id, or a new item's kind, travels in the link's state
                  ...["placement/edit", "placement/new"].map((path) => ({
                    path,
                    lazy: () => import("@/features/content/pages/placement-editor-page"),
                  })),
                  {
                    path: "content/new",
                    lazy: () => import("@/features/content/pages/add-content-page"),
                  },
                  {
                    // The content's id travels in the link's state: the language is the only part of a URL that changes
                    path: "content/edit",
                    lazy: () => import("@/features/content/pages/content-editor-page"),
                  },
                ],
              },

              {
                path: "review",
                handle: { bare: true },
                lazy: () => import("@/features/review/pages/review-layout"),
                children: [
                  { index: true, lazy: () => import("@/features/review/pages/dashboard") },
                  { path: "reports", lazy: () => import("@/features/review/pages/reports") },
                  { path: "queue", lazy: () => import("@/features/review/pages/queue") },
                  {
                    path: "queue/detail",
                    lazy: () => import("@/features/review/pages/review-detail"),
                  },
                  {
                    path: "placement",
                    lazy: () => import("@/features/review/pages/placement-queue"),
                  },
                  {
                    // The item's id travels in the link's state
                    path: "placement/detail",
                    lazy: () => import("@/features/review/pages/placement-detail"),
                  },
                  ...["taxonomy", "publish", "statistics"].map((path) => ({
                    path,
                    lazy: () => import("@/features/review/pages/operations"),
                  })),
                  {
                    path: "notifications",
                    lazy: () => import("@/features/review/pages/notifications"),
                  },
                  { path: "settings", lazy: () => import("@/features/review/pages/settings") },
                ],
              },
              // FE-14: the platform admin's console (Figma "Platform Admin").
              {
                path: "admin",
                handle: { bare: true },
                lazy: () => import("@/features/admin/pages/admin-layout"),
                children: [
                  {
                    index: true,
                    lazy: () => import("@/features/admin/pages/dashboard-page"),
                  },
                  { path: "sessions", lazy: () => import("@/features/admin/pages/sessions-page") },
                  { path: "reports", lazy: () => import("@/features/admin/pages/reports-page") },
                  { path: "revenue", lazy: () => import("@/features/admin/pages/revenue-page") },
                  {
                    path: "subscriptions",
                    lazy: () => import("@/features/admin/pages/subscriptions-page"),
                  },
                  {
                    path: "subscriptions/plans",
                    lazy: () => import("@/features/admin/pages/plans-page"),
                  },
                  {
                    path: "subscriptions/coupons",
                    lazy: () => import("@/features/admin/pages/coupons-page"),
                  },
                  { path: "emails", lazy: () => import("@/features/admin/pages/emails-page") },
                  { path: "settings", lazy: () => import("@/features/admin/pages/settings-page") },
                  {
                    path: "support-flags",
                    lazy: () => import("@/features/admin/pages/support-flags-page"),
                  },
                  { path: "audit", lazy: () => import("@/features/admin/pages/audit-page") },
                  {
                    path: "users",
                    lazy: () => import("@/features/admin/pages/users-layout"),
                    children: [
                      {
                        index: true,
                        loader: ({ params }) =>
                          replace("/" + params.locale + "/admin/users/customers"),
                      },
                      {
                        path: "customers",
                        lazy: () => import("@/features/admin/pages/customers-page"),
                      },
                      { path: "staff", lazy: () => import("@/features/admin/pages/staff-page") },
                      {
                        path: "assignments",
                        lazy: () => import("@/features/admin/pages/assignments-page"),
                      },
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
