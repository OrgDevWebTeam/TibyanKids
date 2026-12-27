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

// Each page's two planets, as in the frames, turning slowly in place. Decorative only, still with reduced motion.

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

// Where the top planet sits in every frame.
const DESKTOP_TOP = "-end-27 top-51 hidden size-65 lg:block";
const PHONE_TOP = "-end-12.5 top-10.5 size-37.5 lg:hidden";

const PLANETS: Record<PlanetPage, Planet[]> = {
  // The terms: the dashboard's sizes and edges, repeated down the long page (Osama, 20/12).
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
  // Section 1, Dashboard. Desktop: saturn and lilac. Phone: violet.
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
  // Section 10, Dashboard empty. Desktop: lilac and orange. Phone: blue and rose.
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
  // Section 2, Family Tasks. Desktop: saturn. Phone: blue.
  tasks: [
    { src: saturnUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:130s] [--turn:reverse]" },
    { src: blueUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
  ],
  // Section 3, Child Growth. Desktop: green and yellow. Phone: lilac.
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
  // Section 7, Child Profile. Desktop: pink and yellow (cut to the planet, so further in). Phone: rose.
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
  // Section 8, Parent Profile. Desktop: yellow (cut to the planet, so further in) and violet. Phone: orange.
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
  // Section 9, Report. Desktop: the grey moon and pink. Phone: saturn and green.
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
  // Section 12, Subscription. Desktop: yellow and violet. Phone: orange and blue.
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
  // Section 14, Sessions. Desktop: yellow, and violet about 1010px down the page. Phone: orange and blue.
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
  // Section 13, Notifications. Desktop: yellow and violet. Phone: orange.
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
  // Section 5, Quran Progress. Desktop: violet and the grey moon. Phone: the dark cratered one.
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
  // Section 4, Weekly Reports. Desktop: blue. Phone: yellow.
  weekly: [
    { src: blueUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:130s] [--turn:reverse]" },
    {
      src: yellowSquareUrl,
      size: 150,
      className: PHONE_TOP,
      turn: "[--spin:130s] [--turn:reverse]",
    },
  ],
  // Section 10, Weekly report not ready. Desktop: lilac and orange. Phone: blue and rose.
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
