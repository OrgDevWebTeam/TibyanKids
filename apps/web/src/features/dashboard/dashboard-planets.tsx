import blueUrl from "@/assets/dashboard/planet-blue.webp";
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
import wideGreenUrl from "@/assets/landing/planet-future.webp";
import widePeachUrl from "@/assets/landing/planet-akhlaq.webp";
import widePinkUrl from "@/assets/landing/planet-faith.webp";
import wideVioletUrl from "@/assets/landing/planet-arabic.webp";

// The decor/planet layers of Figma "Parent Dashboard": each page has its own two planets at 14%,
// placed as in its frames (and mirrored in Arabic, as the Arabic frames are). Each one turns
// slowly on itself, as the designer asked (27/11): it spins in place and never travels, slow enough
// not to pull the eye (two minutes or so a turn). Decorative only: hidden from assistive tech,
// never in the way of the pointer, and still with reduced motion. The frame clips what falls past
// its edges. In every frame but the Dashboard's desktop one, one of the two planets lies outside
// the frame (below it), so only the other is drawn.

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
  /** The design's opacity, when it is not the usual 14%. */
  opacity?: "opacity-35";
};

export type PlanetPage =
  /** The terms and the privacy policy, in the dashboard and in public. */
  | "terms"
  | "home"
  | "empty"
  | "tasks"
  | "growth"
  /** One recited ayah to review (Teacher dashboard, 11 · Recitation review). */
  | "teacherRecitation"
  /** The teacher's students and one student (Teacher dashboard, 12 · My students). */
  | "teacherStudents"
  | "teacherStudent"
  | "addChild"
  | "profile"
  | "parentProfile"
  | "report"
  | "subscription"
  | "sessions"
  | "quran"
  /** The teacher's settings (Teacher dashboard, 10 · Settings). */
  | "teacherSettings"
  | "weekly"
  | "weeklyPending"
  /** Quran reviews (Teacher dashboard, 7): Waiting list, Review sent and Empty. */
  | "teacherReviews"
  | "teacherReviewSent"
  | "teacherNoReviews"
  /** The teacher's home (Teacher dashboard, 13 · Dashboard). */
  | "teacherHome"
  /** Teacher dashboard, 9 · Notifications: the list and the empty page. */
  | "teacherNotifications"
  | "teacherNotificationsEmpty"
  /** The teacher's own profile (Teacher dashboard, 1 · Profile). */
  | "teacherProfile"
  /** The teacher's weekly hours (Teacher dashboard, 2 · Availability). */
  | "teacherAvailability"
  /** Reserved sessions (Teacher dashboard, 3): Upcoming, Past, and a session's details. */
  | "teacherSessions"
  | "teacherNoSessions"
  | "teacherPastSessions"
  | "teacherSession";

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
  // Teacher dashboard, 3 · Reserved sessions · Upcoming, at 35%. Desktop: green below the list's
  // far side and violet half past the far edge. Phone: green by the tabs, past the far edge.
  teacherSessions: [
    {
      src: greenUrl,
      size: 72,
      className: "end-59 top-[851px] hidden size-18 lg:block",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: violetUrl,
      size: 64,
      className: "end-1 top-[820px] hidden size-16 lg:block",
      turn: "[--spin:100s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: greenUrl,
      size: 68,
      className: "-end-5 top-46.5 size-17 lg:hidden",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
  ],
  // 3 · Reserved sessions · Empty. Desktop: green by the top of the far edge and the yellow saturn
  // lower down, both partly past it. Phone: the yellow saturn by the empty card's top corner, and
  // pink at the bottom of the near edge.
  teacherNoSessions: [
    {
      src: greenUrl,
      size: 44,
      className: "-end-2 top-71.5 hidden size-11 lg:block",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 64,
      className: "-end-1 top-[842px] hidden size-16 lg:block",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 80,
      className: "end-3 top-52.5 size-20 lg:hidden",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 40,
      className: "-start-4 top-[668px] size-10 lg:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
  ],
  // 3 · Past. Desktop: coral under the follow-up panel's near side, pink at the far edge above it
  // and violet at the bottom. Phone: pink by the tabs, past the far edge.
  teacherPastSessions: [
    {
      src: coralUrl,
      size: 80,
      className: "end-68 top-[794px] hidden size-20 lg:block",
      turn: "[--spin:110s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 44,
      className: "end-0 top-[674px] hidden size-11 lg:block",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: violetUrl,
      size: 64,
      className: "end-1 top-[945px] hidden size-16 lg:block",
      turn: "[--spin:120s]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 60,
      className: "-end-2 top-46 size-15 lg:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
  ],
  // 3 · Session details. Desktop: green behind the summary card's near corner, coral half past the
  // far edge beside it and lilac at the bottom. Phone: violet by Back to reserved sessions.
  teacherSession: [
    {
      src: greenUrl,
      size: 56,
      className: "end-74 top-159 hidden size-14 lg:block",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: coralUrl,
      size: 44,
      className: "-end-2 top-157 hidden size-11 lg:block",
      turn: "[--spin:100s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: lilacUrl,
      size: 72,
      className: "end-3 top-[927px] hidden size-18 lg:block",
      turn: "[--spin:120s]",
      opacity: "opacity-35",
    },
    {
      src: violetUrl,
      size: 40,
      className: "end-1 top-20 size-10 lg:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
  ],
  // Teacher dashboard, 2 · Availability (checked 16/12 on Selected, desktop and phone), at 35%.
  // Desktop: saturn under the time zone pill, half behind the card's top corner, and green half
  // past the far edge beside it. Phone: a smaller saturn at the card's top corner. Placed by the
  // card, as in the frames (its centre about 36px above the card on desktop, 14px below on phones).
  teacherAvailability: [
    {
      src: saturnUrl,
      size: 100,
      className: "end-53 top-30 hidden size-25 lg:block",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: greenUrl,
      size: 140,
      className: "-end-11 top-23.5 hidden size-35 lg:block",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 96,
      className: "end-0 top-58.5 size-24 lg:hidden",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
  ],
  // Teacher dashboard, 7 · Quran recording review, at 35%: the wide planets, each state its own,
  // with a set for desktop (xl), tablet (lg) and phones. Phone tops leave out the frames' 47px
  // status bar and follow the cards, 29px lower here under the taller top bar. Waiting list: desktop
  // violet beside the first row and green lower down, both past the far edge; tablet yellow and
  // green past it; phone pink by the second row.
  teacherReviews: [
    {
      src: wideVioletUrl,
      size: 131,
      height: 82,
      className: "-end-[38px] top-[368px] hidden h-[82px] w-[131px] xl:block",
      turn: "[--spin:120s]",
      opacity: "opacity-35",
    },
    {
      src: wideGreenUrl,
      size: 154,
      height: 96,
      className: "-end-[76px] top-[805px] hidden h-[96px] w-[154px] xl:block",
      turn: "[--spin:110s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: yellowUrl,
      size: 100,
      height: 62,
      className: "-end-[21px] top-[519px] hidden h-[62px] w-[100px] lg:block xl:hidden",
      turn: "[--spin:130s]",
      opacity: "opacity-35",
    },
    {
      src: wideGreenUrl,
      size: 125,
      height: 78,
      className: "-end-[46px] top-[726px] hidden h-[78px] w-[125px] lg:block xl:hidden",
      turn: "[--spin:110s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: widePinkUrl,
      size: 64,
      height: 40,
      className: "-end-[47px] top-[662px] h-[40px] w-[64px] lg:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
  ],
  // Review sent: the toast pushes the page down. Desktop pink behind the toast's far end, violet
  // beside the first row and peach lower down; tablet peach and a small green; phone violet past the
  // near edge and green past the far one, by the last row.
  teacherReviewSent: [
    {
      src: widePinkUrl,
      size: 115,
      height: 72,
      className: "-end-[47px] top-[132px] hidden h-[72px] w-[115px] xl:block",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: wideVioletUrl,
      size: 139,
      height: 87,
      className: "-end-[73px] top-[442px] hidden h-[87px] w-[139px] xl:block",
      turn: "[--spin:120s]",
      opacity: "opacity-35",
    },
    {
      src: widePeachUrl,
      size: 154,
      height: 96,
      className: "-end-[79px] top-[781px] hidden h-[96px] w-[154px] xl:block",
      turn: "[--spin:110s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: widePeachUrl,
      size: 130,
      height: 81,
      className: "-end-[86px] top-[526px] hidden h-[81px] w-[130px] lg:block xl:hidden",
      turn: "[--spin:110s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: wideGreenUrl,
      size: 60,
      height: 37,
      className: "-end-[16px] top-[733px] hidden h-[37px] w-[60px] lg:block xl:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: wideVioletUrl,
      size: 90,
      height: 56,
      className: "-start-[63px] top-[688px] h-[56px] w-[90px] lg:hidden",
      turn: "[--spin:120s]",
      opacity: "opacity-35",
    },
    {
      src: wideGreenUrl,
      size: 75,
      height: 47,
      className: "-end-[21px] top-[714px] h-[47px] w-[75px] lg:hidden",
      turn: "[--spin:110s] [--turn:reverse]",
      opacity: "opacity-35",
    },
  ],
  // Empty: desktop green above the card's far corner, pink below the card and yellow past the far
  // edge; tablet yellow and a small pink past it; phone peach under the card's far corner and pink
  // past the near edge.
  teacherNoReviews: [
    {
      src: wideGreenUrl,
      size: 131,
      height: 82,
      className: "-end-[64px] top-[224px] hidden h-[82px] w-[131px] xl:block",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: widePinkUrl,
      size: 128,
      height: 80,
      className: "end-[246px] top-[710px] hidden h-[80px] w-[128px] xl:block",
      turn: "[--spin:100s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: yellowUrl,
      size: 155,
      height: 97,
      className: "-end-[74px] top-[756px] hidden h-[97px] w-[155px] xl:block",
      turn: "[--spin:130s]",
      opacity: "opacity-35",
    },
    {
      src: yellowUrl,
      size: 130,
      height: 81,
      className: "-end-[79px] top-[525px] hidden h-[81px] w-[130px] lg:block xl:hidden",
      turn: "[--spin:130s]",
      opacity: "opacity-35",
    },
    {
      src: widePinkUrl,
      size: 60,
      height: 37,
      className: "-end-[16px] top-[726px] hidden h-[37px] w-[60px] lg:block xl:hidden",
      turn: "[--spin:100s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: widePeachUrl,
      size: 80,
      height: 50,
      className: "end-[18px] top-[547px] h-[50px] w-[80px] lg:hidden",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: widePinkUrl,
      size: 90,
      height: 56,
      className: "-start-[44px] top-[656px] h-[56px] w-[90px] lg:hidden",
      turn: "[--spin:100s] [--turn:reverse]",
      opacity: "opacity-35",
    },
  ],
  // Teacher dashboard, 1 · Profile, at 35%. Desktop: coral behind the name card's far corner, the
  // yellow saturn past the far edge at the bottom, and pink below the qualifications. Phone: coral
  // by the name card and pink by the last card, both half past the far edge.
  teacherProfile: [
    {
      src: orangeUrl,
      size: 170,
      className: "-end-10 top-60 hidden size-[170px] lg:block",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 195,
      className: "-end-12 bottom-10 hidden size-[195px] lg:block",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 116,
      className: "end-58 -bottom-7 hidden size-29 lg:block",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: orangeUrl,
      size: 60,
      className: "-end-1 top-[381px] size-15 lg:hidden",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 65,
      className: "-end-6 bottom-9 size-[65px] lg:hidden",
      turn: "[--spin:100s] [--turn:reverse]",
      opacity: "opacity-35",
    },
  ],
  // Teacher dashboard, 13 · Dashboard. Desktop: saturn at the bottom, past the far edge. Phone:
  // lilac beside the last tile, and coral half past the far edge.
  teacherHome: [
    {
      src: saturnUrl,
      size: 200,
      className: "-end-14 bottom-27 hidden size-50 lg:block",
      turn: "[--spin:130s] [--turn:reverse]",
    },
    {
      src: lilacUrl,
      size: 60,
      className: "start-58 top-[720px] size-15 lg:hidden",
      turn: "[--spin:100s]",
    },
    {
      src: coralUrl,
      size: 80,
      className: "-end-7 top-[690px] size-20 lg:hidden",
      turn: "[--spin:110s] [--turn:reverse]",
    },
  ],
  // Teacher dashboard, 9 · Notifications, at 35%, from the page's top (below the top bar). List,
  // desktop: violet half past the far edge and the yellow saturn beside it, below the cards. Empty,
  // desktop: violet below the card, yellow saturn and pink past the far edge. Phones: two by the
  // cards, half past the edges.
  teacherNotifications: [
    {
      src: violetUrl,
      size: 120,
      className: "-end-8 top-[778px] hidden size-30 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 86,
      className: "end-56 top-[860px] hidden size-21.5 lg:block",
      turn: "[--spin:130s]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 56,
      className: "-start-6 top-[640px] size-14 lg:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 48,
      className: "-end-5 top-[640px] size-12 lg:hidden",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
  ],
  teacherNotificationsEmpty: [
    {
      src: violetUrl,
      size: 119,
      className: "end-63.5 top-[412px] hidden size-30 lg:block",
      turn: "[--spin:120s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 84,
      className: "-end-5 top-[418px] hidden size-21 lg:block",
      turn: "[--spin:130s]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 104,
      className: "-end-6.5 top-[769px] hidden size-26 lg:block",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: violetUrl,
      size: 64,
      className: "-start-4 top-[430px] size-16 lg:hidden",
      turn: "[--spin:120s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: greenUrl,
      size: 72,
      className: "-end-6 top-[360px] size-18 lg:hidden",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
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
  // edge, and coral at the bottom by the sidebar, 144px in and 144px below the frame. Phone: blue
  // by the top bar and rose at the bottom, 60px past the near edge and 54px below the frame.
  empty: [
    { src: lilacUrl, size: 260, className: DESKTOP_TOP, turn: "[--spin:110s]" },
    {
      src: coralUrl,
      size: 320,
      className: "start-36 -bottom-36 hidden size-80 lg:block",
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
  // Teacher dashboard, 10 · Settings, at 35%, from the page's top (below the top bar). Desktop: pink
  // half behind the Language card's far corner, and green and the yellow saturn at the bottom,
  // mostly below the frame. Phone: the moon beside the Language and Theme cards, past the far edge.
  teacherSettings: [
    {
      src: pinkUrl,
      size: 112,
      className: "end-3.5 top-[214px] hidden size-28 lg:block",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: greenUrl,
      size: 76,
      className: "end-1 top-[912px] hidden size-19 lg:block",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 64,
      className: "end-[280px] top-[937px] hidden size-16 lg:block",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: moonUrl,
      size: 100,
      className: "-end-19.5 top-[177px] size-25 lg:hidden",
      turn: "[--spin:120s] [--turn:reverse]",
      opacity: "opacity-35",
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
  // Profile. Phone: coral by the top bar and lilac at the bottom, 60px past the near edge.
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
    { src: coralUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
    {
      src: lilacUrl,
      size: 200,
      className: "-start-15 -bottom-10 size-50 lg:hidden",
      turn: "[--spin:120s] [--turn:reverse]",
    },
  ],
  // Section 14, Sessions (checked 15/12 on Upcoming `666:74589` and Past sessions `673:79892`).
  // Desktop: yellow at the top past the far edge (`673:79894`, 260px, placed as on Parent Profile)
  // and violet by the sidebar (`673:79893`, 320px), 147px in and about 1010px down the page, half
  // behind the cards; on a shorter page, at its bottom as on the other pages. Phone: coral by the
  // top bar.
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
    { src: coralUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
  ],
  // Section 5, Quran Progress (checked 15/12): violet on desktop, at the top past the far edge
  // (`decor/planet · violet`, 260px); lilac on phones by the child's name (`decor/planet · crater`,
  // 150px; the saturn lies outside the frame). And the grey moon at the bottom by the sidebar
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
    { src: lilacUrl, size: 150, className: PHONE_TOP, turn: "[--spin:110s]" },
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
  // Teacher dashboard, 11 · Recitation review, at 35%, placed from the page's top (below the top
  // bar) and its bottom, as the cards' length changes with what the AI found. Desktop: pink beside
  // the status, a small pink and the saturn past the far edge by the last cards. Tablet: pink by the
  // title and the saturn by the last card. Phone: pink by the title, green by the prior attempts
  // and violet by the buttons, each half past the far edge.
  teacherRecitation: [
    {
      src: pinkUrl,
      size: 111,
      className: "end-[205px] top-[33px] hidden size-[111px] xl:block",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 88,
      className: "end-[244px] bottom-[293px] hidden size-22 xl:block",
      turn: "[--spin:110s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 117,
      className: "-end-[31px] bottom-[288px] hidden size-[117px] xl:block",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 96,
      className: "end-10 top-[33px] hidden size-24 lg:block xl:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 100,
      className: "-end-8 bottom-30 hidden size-25 lg:block xl:hidden",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 56,
      className: "-end-5 top-[200px] size-14 lg:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: greenUrl,
      size: 56,
      className: "-end-6 bottom-[1050px] size-14 lg:hidden",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: violetUrl,
      size: 64,
      className: "-end-7 bottom-[230px] size-16 lg:hidden",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
  ],
  // Teacher dashboard, 12 · My students, at 35%, from the page's top (below the top bar). List,
  // desktop: pink below the cards, peach and a small pink past the far edge. Details, desktop:
  // pink by the name, peach past the far edge, green at the bottom. Phones: two beside the cards.
  teacherStudents: [
    {
      src: pinkUrl,
      size: 62,
      className: "end-[282px] top-[720px] hidden size-[62px] lg:block",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 100,
      className: "-end-5 top-[638px] hidden size-25 lg:block",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 40,
      className: "-end-1 top-[895px] hidden size-10 lg:block",
      turn: "[--spin:110s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 48,
      className: "-end-5 top-[520px] size-12 lg:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 56,
      className: "-end-6 top-[780px] size-14 lg:hidden",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
  ],
  teacherStudent: [
    {
      src: pinkUrl,
      size: 100,
      className: "end-[263px] top-[53px] hidden size-25 lg:block",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 88,
      className: "-end-6 top-24 hidden size-22 lg:block",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
    },
    {
      src: greenUrl,
      size: 112,
      className: "end-4.5 top-[807px] hidden size-28 lg:block",
      turn: "[--spin:110s]",
      opacity: "opacity-35",
    },
    {
      src: pinkUrl,
      size: 56,
      className: "-end-2 top-[100px] size-14 lg:hidden",
      turn: "[--spin:100s]",
      opacity: "opacity-35",
    },
    {
      src: saturnUrl,
      size: 48,
      className: "-start-4 top-[420px] size-12 lg:hidden",
      turn: "[--spin:130s] [--turn:reverse]",
      opacity: "opacity-35",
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
  if (path.endsWith("/dashboard/quran")) return "quran";
  if (path.endsWith("/dashboard/weekly")) return "weekly";
  return undefined;
}

const SPIN = "absolute motion-safe:animate-[spin_var(--spin)_linear_infinite_var(--turn,normal)]";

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
          className={`${SPIN} ${planet.opacity ?? "opacity-14"} ${planet.className} ${planet.turn}`}
        />
      ))}
    </div>
  );
}
