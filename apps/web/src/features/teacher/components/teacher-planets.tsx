import type { CSSProperties } from "react";
import blueUrl from "@/assets/landing/planet-arabic.webp";
import coralUrl from "@/assets/landing/planet-akhlaq.webp";
import greenUrl from "@/assets/landing/planet-future.webp";
import roseUrl from "@/assets/landing/planet-faith.webp";
import yellowUrl from "@/assets/landing/planet-quran.webp";

// The planets behind the teacher's pages: the decor/planet layers of Figma "tibyan v2", Teacher
// dashboard. Every one of its frames uses only five pictures, all flat and ringed, at 35%: the
// layers are named PIC1 to PIC5, and the names here follow them, so a page cannot take a picture
// the design does not have there. (The painted Saturn, moon and craters belong to the parent's
// pages: dashboard-planets.tsx.)
//
// Each page has a set for desktop (1440 frames, from xl), tablet (1024, lg) and phones (390), read
// layer by layer on the Light · EN frames; the Arabic frames mirror them. They turn slowly in place
// and stand still with reduced motion. Decorative only, behind the cards: what the design hides
// behind a card shows only where the page has a gap there.

/** The five pictures, by their layer's name. */
const ART = {
  PIC1: roseUrl,
  PIC2: blueUrl,
  PIC3: yellowUrl,
  PIC4: coralUrl,
  PIC5: greenUrl,
} as const;

/** The planet fills this much of its square layer; the pictures here are cut to the planet. */
const FILL = 0.91;
/** The pictures' height for their width. */
const RATIO = 400 / 640;

type Place = {
  art: keyof typeof ART;
  /** The layer's size in the design, in px. */
  box: number;
  /** From the planet's centre to the far edge (or the near one); past the edge when negative. */
  x: { end: number } | { start: number };
  /** From the centre up to the top bar, or down to the page's bottom for what sits by its end. */
  y: { top: number } | { bottom: number };
};

const at = (art: Place["art"], box: number, x: Place["x"], y: Place["y"]): Place => ({
  art,
  box,
  x,
  y,
});

export type TeacherPlanetPage =
  /** 13 · Dashboard. */
  | "home"
  /** 1 · Profile. */
  | "profile"
  /** 2 · Availability. */
  | "availability"
  /** 3 · Reserved sessions: Upcoming, Empty, Past, and a session's details. */
  | "sessions"
  | "noSessions"
  | "pastSessions"
  | "session"
  /** 7 · Quran recording review: Waiting list, Review sent and Empty. */
  | "reviews"
  | "reviewSent"
  | "noReviews"
  /** 9 · Notifications: the list and the empty page. */
  | "notifications"
  | "noNotifications"
  /** 10 · Settings. */
  | "settings"
  /** 11 · Recitation review. */
  | "recitation"
  /** 12 · My students, and one student. */
  | "students"
  | "student";

type Sets = { desktop: Place[]; tablet: Place[]; phone: Place[] };

const PLANETS: Record<TeacherPlanetPage, Sets> = {
  // 13 · Dashboard. Tablet and phone: in the tiles' empty sixth place.
  home: {
    desktop: [at("PIC3", 180, { end: 14 }, { bottom: 169 })],
    tablet: [
      at("PIC5", 161, { end: 27 }, { top: 411 }),
      at("PIC3", 65, { end: 202 }, { top: 455 }),
    ],
    phone: [at("PIC2", 61, { end: 145 }, { top: 611 }), at("PIC4", 96, { end: 14 }, { top: 596 })],
  },
  // 1 · Profile · View.
  profile: {
    desktop: [
      at("PIC4", 170, { end: 74 }, { top: 254 }),
      at("PIC1", 116, { end: 289 }, { bottom: 32 }),
      at("PIC3", 195, { end: 24 }, { bottom: 113 }),
    ],
    tablet: [
      at("PIC3", 119, { end: 40 }, { top: 275 }),
      at("PIC2", 140, { end: 40 }, { top: 814 }),
      at("PIC5", 161, { end: 16 }, { bottom: 86 }),
    ],
    phone: [at("PIC1", 65, { end: 6 }, { top: 361 }), at("PIC4", 60, { end: 6 }, { bottom: 42 })],
  },
  // 2 · Availability · Selected.
  availability: {
    desktop: [
      at("PIC3", 105, { end: 264 }, { top: 101 }),
      at("PIC5", 145, { end: 25 }, { top: 98 }),
    ],
    tablet: [
      at("PIC4", 161, { end: 14 }, { top: 104 }),
      at("PIC5", 87, { end: 207 }, { bottom: 22 }),
      at("PIC2", 95, { end: 14 }, { bottom: 17 }),
    ],
    phone: [at("PIC3", 96, { end: 55 }, { top: 183 }), at("PIC1", 68, { start: 4 }, { top: 955 })],
  },
  // 3 · Reserved sessions · Upcoming.
  sessions: {
    desktop: [
      at("PIC5", 136, { end: 266 }, { bottom: 141 }),
      at("PIC2", 145, { end: 3 }, { bottom: 184 }),
    ],
    tablet: [at("PIC1", 129, { end: 39 }, { top: 184 })],
    phone: [at("PIC5", 96, { end: 7 }, { top: 160 })],
  },
  // 3 · Empty.
  noSessions: {
    desktop: [
      at("PIC1", 156, { end: 312 }, { top: 391 }),
      at("PIC5", 145, { end: 3 }, { top: 241 }),
      at("PIC3", 170, { end: 2 }, { bottom: 146 }),
    ],
    tablet: [
      at("PIC5", 87, { end: 209 }, { top: 259 }),
      at("PIC2", 119, { end: 17 }, { top: 324 }),
      at("PIC4", 161, { end: 17 }, { bottom: 40 }),
    ],
    phone: [
      at("PIC3", 96, { end: 54 }, { top: 184 }),
      at("PIC1", 88, { start: 1 }, { bottom: 72 }),
    ],
  },
  // 3 · Past.
  pastSessions: {
    desktop: [
      at("PIC4", 170, { end: 313 }, { bottom: 196 }),
      at("PIC1", 145, { end: 3 }, { top: 623 }),
      at("PIC2", 121, { end: 25 }, { bottom: 53 }),
    ],
    tablet: [
      at("PIC1", 87, { end: 209 }, { top: 164 }),
      at("PIC5", 129, { end: 12 }, { top: 184 }),
      at("PIC3", 119, { end: 42 }, { bottom: 14 }),
    ],
    phone: [at("PIC4", 96, { end: 5 }, { top: 162 })],
  },
  // 3 · Detail · Upcoming.
  session: {
    desktop: [
      at("PIC5", 156, { end: 313 }, { top: 583 }),
      at("PIC4", 145, { end: 0 }, { top: 577 }),
      at("PIC2", 170, { end: 25 }, { bottom: 51 }),
    ],
    tablet: [at("PIC5", 95, { end: 26 }, { top: 216 }), at("PIC3", 87, { end: 26 }, { top: 404 })],
    phone: [at("PIC2", 51, { end: 24 }, { top: 43 })],
  },
  // 7 · Waiting list.
  reviews: {
    desktop: [
      at("PIC2", 145, { end: 25 }, { top: 336 }),
      at("PIC3", 156, { end: 312 }, { top: 629 }),
      at("PIC5", 170, { end: 0 }, { bottom: 172 }),
    ],
    tablet: [
      at("PIC3", 100, { end: 41 }, { top: 482 }),
      at("PIC5", 140, { end: 41 }, { bottom: 58 }),
    ],
    phone: [at("PIC1", 51, { end: 7 }, { bottom: 115 })],
  },
  // 7 · Review sent.
  reviewSent: {
    desktop: [
      at("PIC1", 145, { end: 2 }, { top: 99 }),
      at("PIC2", 156, { end: 3 }, { top: 414 }),
      at("PIC4", 170, { end: -1 }, { bottom: 195 }),
    ],
    tablet: [
      at("PIC4", 140, { end: 41 }, { top: 502 }),
      at("PIC5", 74, { end: 17 }, { bottom: 31 }),
    ],
    phone: [
      at("PIC2", 88, { start: 24 }, { bottom: 73 }),
      at("PIC5", 82, { end: 31 }, { bottom: 51 }),
    ],
  },
  // 7 · Empty.
  noReviews: {
    desktop: [
      at("PIC5", 145, { end: 0 }, { top: 193 }),
      at("PIC1", 156, { end: 312 }, { top: 677 }),
      at("PIC3", 170, { end: 0 }, { top: 733 }),
    ],
    tablet: [
      at("PIC3", 140, { end: 17 }, { bottom: 195 }),
      at("PIC4", 74, { end: 16 }, { bottom: 13 }),
    ],
    phone: [
      at("PIC1", 110, { start: 0 }, { bottom: 109 }),
      at("PIC4", 82, { end: 55 }, { top: 488 }),
    ],
  },
  // 9 · List.
  notifications: {
    desktop: [
      at("PIC5", 145, { end: 312 }, { top: 673 }),
      at("PIC3", 105, { end: 264 }, { bottom: 61 }),
      at("PIC2", 195, { end: 0 }, { bottom: 111 }),
    ],
    tablet: [
      at("PIC3", 87, { end: 209 }, { bottom: 163 }),
      at("PIC5", 119, { end: 18 }, { bottom: 171 }),
    ],
    phone: [at("PIC1", 88, { start: 24 }, { top: 659 }), at("PIC3", 60, { end: 5 }, { top: 670 })],
  },
  // 9 · Empty.
  noNotifications: {
    desktop: [
      at("PIC2", 170, { end: 313 }, { top: 469 }),
      at("PIC4", 145, { end: 0 }, { top: 457 }),
      at("PIC1", 195, { end: 2 }, { bottom: 134 }),
    ],
    tablet: [
      at("PIC2", 87, { end: 209 }, { bottom: 126 }),
      at("PIC4", 119, { end: 17 }, { bottom: 180 }),
    ],
    phone: [
      at("PIC2", 96, { start: 25 }, { top: 424 }),
      at("PIC5", 110, { end: 30 }, { top: 383 }),
    ],
  },
  // 10 · Default.
  settings: {
    desktop: [
      at("PIC1", 170, { end: 73 }, { top: 278 }),
      at("PIC3", 116, { end: 313 }, { bottom: 17 }),
      at("PIC5", 121, { end: 49 }, { bottom: 39 }),
    ],
    tablet: [
      at("PIC3", 119, { end: 17 }, { top: 298 }),
      at("PIC4", 129, { end: 42 }, { top: 544 }),
      at("PIC1", 140, { end: 17 }, { bottom: 77 }),
    ],
    phone: [
      at("PIC4", 68, { end: 7 }, { top: 288 }),
      at("PIC1", 77, { start: 25 }, { bottom: 50 }),
    ],
  },
  // 11 · Default. The lower ones follow the page's end: its length changes with what the AI found.
  recitation: {
    desktop: [
      at("PIC1", 145, { end: 265 }, { top: 97 }),
      at("PIC2", 156, { end: 312 }, { bottom: 374 }),
      at("PIC4", 170, { end: 1 }, { bottom: 319 }),
    ],
    tablet: [
      at("PIC4", 140, { end: 41 }, { bottom: 1683 }),
      at("PIC5", 119, { end: 39 }, { bottom: 901 }),
      at("PIC2", 161, { end: 14 }, { bottom: 62 }),
    ],
    phone: [
      at("PIC4", 65, { end: 8 }, { bottom: 1122 }),
      at("PIC1", 68, { end: 10 }, { bottom: 98 }),
    ],
  },
  // 12 · Assigned only.
  students: {
    desktop: [
      at("PIC1", 121, { end: 312 }, { bottom: 196 }),
      at("PIC3", 170, { end: 48 }, { top: 684 }),
      at("PIC4", 90, { end: 0 }, { bottom: 43 }),
    ],
    tablet: [
      at("PIC1", 140, { end: 16 }, { top: 477 }),
      at("PIC2", 74, { end: 40 }, { top: 683 }),
      at("PIC4", 161, { end: 17 }, { bottom: 81 }),
    ],
    phone: [at("PIC1", 65, { end: 6 }, { top: 527 }), at("PIC3", 68, { end: 6 }, { top: 767 })],
  },
  // 12 · Student details.
  student: {
    desktop: [
      at("PIC1", 170, { end: 312 }, { top: 109 }),
      at("PIC3", 145, { end: 0 }, { top: 144 }),
      at("PIC5", 195, { end: 25 }, { bottom: 88 }),
    ],
    tablet: [
      at("PIC5", 87, { end: 209 }, { top: 116 }),
      at("PIC2", 119, { end: 17 }, { top: 178 }),
      at("PIC4", 161, { end: 16 }, { bottom: 104 }),
    ],
    phone: [at("PIC1", 82, { end: 31 }, { top: 130 }), at("PIC4", 60, { start: 1 }, { top: 574 })],
  },
};

const SCREENS = {
  desktop: "hidden xl:block",
  tablet: "hidden lg:block xl:hidden",
  phone: "lg:hidden",
} as const;

/** Slow turns, not all alike, every other one the other way round. */
const TURNS = [
  "[--spin:110s]",
  "[--spin:130s] [--turn:reverse]",
  "[--spin:120s]",
  "[--spin:100s] [--turn:reverse]",
] as const;

function placeStyle({ box, x, y }: Place): CSSProperties {
  const width = box * FILL;
  const height = width * RATIO;
  return {
    width,
    height,
    ...("end" in x
      ? { insetInlineEnd: x.end - width / 2 }
      : { insetInlineStart: x.start - width / 2 }),
    ...("top" in y ? { top: y.top - height / 2 } : { bottom: y.bottom - height / 2 }),
  };
}

/**
 * The page's planets, placed from under the top bar. `underTopBar` is for the frame around the
 * page, whose box starts at the bar's top; the pages themselves already start below it.
 */
export function TeacherPlanets({
  page,
  underTopBar = false,
}: {
  page: TeacherPlanetPage;
  underTopBar?: boolean;
}) {
  const sets = PLANETS[page];
  return (
    <div
      aria-hidden="true"
      data-planets={page}
      className={`pointer-events-none absolute inset-0 z-0 ${underTopBar ? "top-16 lg:top-18" : ""}`}
    >
      {(["desktop", "tablet", "phone"] as const).flatMap((screen) =>
        sets[screen].map((place, i) => (
          <img
            key={`${screen}-${place.art}`}
            src={ART[place.art]}
            alt=""
            width={640}
            height={400}
            style={placeStyle(place)}
            className={`absolute max-w-none opacity-35 motion-safe:animate-[spin_var(--spin)_linear_infinite_var(--turn,normal)] ${TURNS[i % TURNS.length]} ${SCREENS[screen]}`}
          />
        )),
      )}
    </div>
  );
}
