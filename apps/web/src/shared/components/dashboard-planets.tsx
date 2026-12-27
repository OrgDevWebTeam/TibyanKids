import blueUrl from "@/assets/dashboard/planet-blue.webp";
import craterUrl from "@/assets/dashboard/planet-crater.webp";
import coralUrl from "@/assets/dashboard/planet-coral.webp";
import greenUrl from "@/assets/dashboard/planet-green.webp";
import lilacUrl from "@/assets/dashboard/planet-lilac.webp";
import moonUrl from "@/assets/dashboard/planet-moon.webp";
import orangeUrl from "@/assets/child/planet6.webp";
import yellowSquareUrl from "@/assets/child/planet-yellow.webp";
import pinkUrl from "@/assets/dashboard/planet-pink.webp";
import roseUrl from "@/assets/dashboard/planet-rose.webp";
import saturnUrl from "@/assets/dashboard/planet-saturn.webp";
import violetUrl from "@/assets/dashboard/planet-violet.webp";
import yellowUrl from "@/assets/landing/planet-quran.webp";

// The decor/planet layers of Figma "Parent Dashboard": each page has its own two planets at 14%,
// placed as in its frames (and mirrored in Arabic, as the Arabic frames are). Each one turns
// slowly on itself, as the designer asked (27/11): it spins in place and never travels, slow enough
// not to pull the eye (two minutes or so a turn). Decorative only: hidden from assistive tech,
// never in the way of the pointer, and still with reduced motion. The frame clips what falls past
// its edges. In every frame but the Dashboard's desktop one, one of the two planets lies outside
// the frame (below it), so only the other is drawn. The teacher's pages have their own pictures:
// teacher-planets.tsx.

type Planet = {
  src: string;
  /** Size in px, as in the design. */
  size: number;
  /** Height in px, for the wide (640 × 400) planets; else the planet is square. */
  height?: number;
  /** Place, size and the screens it shows on, as static classes. */
  className: string;
  /** Seconds a turn, and the way it turns. */
  turn: `[--spin:${number}s]` | `[--spin:${number}s] [--turn:reverse]`;
};

export type PlanetPage =
  /** The terms and the privacy policy, in the dashboard and in public. */
  | "terms"
  | "home"
  | "empty"
  | "tasks"
  | "growth"
  | "addChild"
  | "profile"
  | "parentProfile"
  | "report"
  | "subscription"
  | "sessions"
  | "notifications"
  | "quran"
  | "weekly"
  | "weeklyPending";

// Where the top planet sits in every frame: on desktop about 200px down and 108px past the far edge,
// on phones 42px down (89px in the frame, which has the phone's 47px status bar above the page) and
// 50px past the far edge.
const DESKTOP_TOP = "-end-27 top-51 hidden size-65 lg:block";
const PHONE_TOP = "-end-12.5 top-10.5 size-37.5 lg:hidden";

const PLANETS: Record<PlanetPage, Planet[]> = {
  // The terms have no planets noted from the design: the dashboard's sizes and edges, repeated down
  // the sides because the page is several screens long (Osama, 20/12).
  terms: [
    { src: saturnUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:130s] [--turn:reverse]" },
    { src: saturnUrl, size: 150, className: PHONE_TOP, turn: "[--spin:130s] [--turn:reverse]" },
    {
      src: lilacUrl,
      size: 260,
      className: "-start-27 top-[24%] hidden size-65 lg:block",
      turn: "[--spin:110s]",
    },
    {
      src: lilacUrl,
      size: 150,
      className: "-start-15 top-[24%] size-37.5 lg:hidden",
      turn: "[--spin:110s]",
    },
    {
      src: coralUrl,
      size: 260,
      className: "-end-27 top-[44%] hidden size-65 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    {
      src: coralUrl,
      size: 150,
      className: "-end-12.5 top-[44%] size-37.5 lg:hidden",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    {
      src: greenUrl,
      size: 260,
      className: "-start-27 top-[64%] hidden size-65 lg:block",
      turn: "[--spin:100s]",
    },
    {
      src: greenUrl,
      size: 150,
      className: "-start-15 top-[64%] size-37.5 lg:hidden",
      turn: "[--spin:100s]",
    },
    {
      src: violetUrl,
      size: 260,
      className: "-end-27 top-[84%] hidden size-65 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    {
      src: violetUrl,
      size: 150,
      className: "-end-12.5 top-[84%] size-37.5 lg:hidden",
      turn: "[--spin:120s] [--turn:reverse]",
    },
  ],
  // Section 1, Dashboard. Desktop: saturn at the top, past the far edge, and lilac at the bottom by
  // the sidebar. Phone: violet by the child's header, past the far edge (the frame's coral planet
  // lies outside the frame, so it does not show).
  home: [
    {
      src: saturnUrl,
      size: 260,
      className: DESKTOP_TOP,
      turn: "[--spin:130s] [--turn:reverse]",
    },
    {
      src: lilacUrl,
      size: 360,
      className: "start-38 -bottom-21 hidden size-90 lg:block",
      turn: "[--spin:110s]",
    },
    {
      src: violetUrl,
      size: 150,
      className: PHONE_TOP,
      turn: "[--spin:100s]",
    },
  ],
  // Section 10, States · Dashboard empty (no child yet). Desktop: lilac at the top, past the far
  // edge, and orange at the bottom by the sidebar (`251:16979`, the file's planet6.png), 150px in and
  // 140px below the frame. Phone: blue by the top bar and rose at the bottom, 60px past the near
  // edge and 54px below the frame.
  empty: [
    { src: lilacUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:110s]" },
    {
      src: orangeUrl,
      size: 320,
      className: "start-37 -bottom-35 hidden size-80 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    { src: blueUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
    {
      src: roseUrl,
      size: 200,
      className: "-start-15 -bottom-13.5 size-50 lg:hidden",
      turn: "[--spin:100s] [--turn:reverse]",
    },
  ],
  // Section 2, Family Tasks: saturn on desktop (green lies outside), blue on phones (pink lies
  // outside).
  tasks: [
    { src: saturnUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:130s] [--turn:reverse]" },
    { src: blueUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
  ],
  // Section 3, Child Growth. Desktop: green (260px) by Week / Month / Year, 72px past the far edge,
  // and yellow (340px, `244:6638`) by the Character card, 184px in and 16px below the frame. Phone:
  // lilac by the child's header (the orange planet lies outside the frame).
  growth: [
    {
      src: greenUrl,
      size: 260,
      className: "-end-18 top-50 hidden size-65 lg:block",
      turn: "[--spin:100s] [--turn:reverse]",
    },
    {
      src: yellowSquareUrl,
      size: 340,
      className: "start-46 -bottom-4 hidden size-85 lg:block",
      turn: "[--spin:130s]",
    },
    { src: lilacUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
  ],
  // Section 6, Add Child: coral on desktop (blue lies outside), green on phones (lilac lies outside).
  addChild: [
    { src: coralUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:120s]" },
    { src: greenUrl, size: 150, className: PHONE_TOP, turn: "[--spin:100s] [--turn:reverse]" },
  ],
  // Section 7, Child Profile. Desktop: pink at the top past the far edge (`248:12083`, 260px, the
  // file's plante3.png) and yellow at the bottom by the sidebar (`248:12084`, 320px: 149px in and
  // 26px above the frame's bottom edge). The yellow picture is the landing page's, cut to the planet
  // (268px of the layer's 320px), so it sits that much further in. Phone: rose by the top bar
  // (`248:12085`, 150px; the green planet lies outside the frame).
  profile: [
    { src: pinkUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:120s] [--turn:reverse]" },
    {
      src: yellowUrl,
      size: 268,
      className: "start-44 bottom-26 hidden h-41.5 w-67 lg:block",
      turn: "[--spin:130s]",
    },
    { src: roseUrl, size: 150, className: PHONE_TOP, turn: "[--spin:100s]" },
  ],
  // Section 8, Parent Profile. Desktop: yellow at the top past the far edge (`894:225582`, 260px; the
  // landing page's picture is cut to the planet, 218px of the layer's 260px, so it sits that much
  // further in) and violet at the bottom by the sidebar (`894:225581`, 320px: 147px in and 120px
  // below the frame). Phone: orange by the top bar (`894:226464`, 150px, the file's planet6.png; the
  // blue planet lies outside the frame).
  parentProfile: [
    {
      src: yellowUrl,
      size: 218,
      className: "-end-22 top-66.5 hidden h-33.75 w-54.5 lg:block",
      turn: "[--spin:130s]",
    },
    {
      src: violetUrl,
      size: 320,
      className: "start-37 -bottom-30 hidden size-80 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    { src: orangeUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
  ],
  // Section 9, Report. Desktop: the grey moon at the top past the far edge (260×271) and pink at
  // the bottom by the sidebar (320px). Phone: saturn by the top bar and green at the bottom, 60px
  // past the near edge.
  report: [
    {
      src: moonUrl,
      size: 260,
      className: "-end-27 top-51 hidden h-67.75 w-65 lg:block",
      turn: "[--spin:120s]",
    },
    {
      src: pinkUrl,
      size: 320,
      className: "start-37 -bottom-35 hidden size-80 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    { src: saturnUrl, size: 150, className: PHONE_TOP, turn: "[--spin:130s] [--turn:reverse]" },
    {
      src: greenUrl,
      size: 200,
      className: "-start-15 -bottom-10 size-50 lg:hidden",
      turn: "[--spin:100s]",
    },
  ],
  // Section 12, Subscription. Desktop: yellow at the top and violet at the bottom, as on Parent
  // Profile. Phone: orange by the top bar (`345:34291`, the file's planet6.png) and blue at the
  // bottom (`345:34290`), 60px past the near edge.
  subscription: [
    {
      src: yellowUrl,
      size: 218,
      className: "-end-22 top-66.5 hidden h-33.75 w-54.5 lg:block",
      turn: "[--spin:130s]",
    },
    {
      src: violetUrl,
      size: 320,
      className: "start-37 -bottom-30 hidden size-80 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    { src: orangeUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
    {
      src: blueUrl,
      size: 200,
      className: "-start-15 -bottom-10 size-50 lg:hidden",
      turn: "[--spin:120s] [--turn:reverse]",
    },
  ],
  // Section 14, Sessions (checked 15/12 on Upcoming `666:74589` and Past sessions `673:79892`).
  // Desktop: yellow at the top past the far edge (`673:79894`, 260px, placed as on Parent Profile)
  // and violet by the sidebar (`673:79893`, 320px), 147px in and about 1010px down the page, half
  // behind the cards; on a shorter page, at its bottom as on the other pages. Phone: orange by the
  // top bar (`666:75409`) and blue near the bottom (`666:75408`), past the near edge.
  sessions: [
    {
      src: yellowUrl,
      size: 218,
      className: "-end-22 top-66.5 hidden h-33.75 w-54.5 lg:block",
      turn: "[--spin:130s]",
    },
    {
      src: violetUrl,
      size: 320,
      className: "start-37 top-[min(63rem,calc(100%-11.25rem))] hidden size-80 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    { src: orangeUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
    {
      src: blueUrl,
      size: 200,
      className: "-start-15 bottom-52 size-50 lg:hidden",
      turn: "[--spin:120s] [--turn:reverse]",
    },
  ],
  // Section 13, Notifications, the list and the empty page: yellow and violet on desktop
  // (`388:36308` and `388:36307`), orange on phones (`388:36829`; the blue one lies outside the
  // frame), placed as on Parent Profile.
  notifications: [
    {
      src: yellowUrl,
      size: 218,
      className: "-end-22 top-66.5 hidden h-33.75 w-54.5 lg:block",
      turn: "[--spin:130s]",
    },
    {
      src: violetUrl,
      size: 320,
      className: "start-37 -bottom-37 hidden size-80 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    { src: orangeUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
  ],
  // Section 5, Quran Progress (checked 15/12): violet on desktop, at the top past the far edge
  // (`decor/planet · violet`, 260px); the dark cratered one on phones by the child's name
  // (`decor/planet · crater`, `246:9409`, 150px; the saturn lies outside the frame). And the grey moon at the bottom by the sidebar
  // (`decor/planet · moon`, 320×334, its moon.png from the file at 2x): 148px in, 120px of it above
  // the frame's bottom edge.
  quran: [
    { src: violetUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:120s] [--turn:reverse]" },
    {
      src: moonUrl,
      size: 320,
      className: "start-37 -bottom-53.5 hidden h-83.5 w-80 lg:block",
      turn: "[--spin:120s]",
    },
    { src: craterUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
  ],
  // Section 4, Weekly Reports, at the top past the far edge: blue on desktop by To (`245:8155`; the
  // rose one lies outside the frame), yellow on phones by the child's name (`245:8157`).
  weekly: [
    { src: blueUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:130s] [--turn:reverse]" },
    {
      src: yellowSquareUrl,
      size: 150,
      className: PHONE_TOP,
      turn: "[--spin:130s] [--turn:reverse]",
    },
  ],
  // Section 10, "States · Weekly report not ready" (a week without a report). Desktop: lilac at the
  // top past the far edge (`251:16990`, 260px) and orange at the bottom by the sidebar (`251:16991`,
  // 320px, the file's planet6.png), about 148px in and 140px below the frame. Phone: blue by the
  // top bar (150px) and rose at the bottom (200px), as on the empty dashboard.
  weeklyPending: [
    { src: lilacUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:110s]" },
    {
      src: orangeUrl,
      size: 320,
      className: "start-37 -bottom-35 hidden size-80 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
    },
    { src: blueUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
    {
      src: roseUrl,
      size: 200,
      className: "-start-15 -bottom-13.5 size-50 lg:hidden",
      turn: "[--spin:100s] [--turn:reverse]",
    },
  ],
};

/** The page whose planets an address shows, if that page's planets are in the repository. */
export function planetPageFor(pathname: string): PlanetPage | undefined {
  const path = pathname.replace(/\/$/, "");
  if (path.endsWith("/dashboard")) return "home";
  if (path.endsWith("/dashboard/tasks")) return "tasks";
  if (path.endsWith("/dashboard/growth")) return "growth";
  if (path.endsWith("/dashboard/add-child")) return "addChild";
  if (path.endsWith("/dashboard/profile")) return "profile";
  if (path.endsWith("/dashboard/parent-profile")) return "parentProfile";
  if (path.endsWith("/dashboard/report")) return "report";
  if (path.includes("/dashboard/subscription")) return "subscription";
  if (path.includes("/dashboard/sessions")) return "sessions";
  if (path.endsWith("/dashboard/notifications")) return "notifications";
  if (path.endsWith("/dashboard/quran")) return "quran";
  if (path.endsWith("/dashboard/weekly")) return "weekly";
  return undefined;
}

const SPIN = "absolute motion-safe:animate-[spin_var(--spin)_linear_infinite_var(--turn,normal)]";

/** The planets behind the page. */
export function DashboardPlanets({ page }: { page: PlanetPage }) {
  return (
    // Behind the cards (the page sits above it, at z-10) and under the sticky top bar (z-30).
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
      {PLANETS[page].map((planet) => (
        <img
          key={`${planet.src}-${planet.size}-${planet.className}`}
          src={planet.src}
          alt=""
          width={planet.size}
          height={planet.height ?? planet.size}
          className={`${SPIN} opacity-14 ${planet.className} ${planet.turn}`}
        />
      ))}
    </div>
  );
}
