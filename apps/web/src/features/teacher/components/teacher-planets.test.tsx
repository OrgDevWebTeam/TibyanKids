import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardPlanets, type PlanetPage } from "@/shared/components/dashboard-planets";
import {
  TeacherPlanets,
  type TeacherPlanetPage,
} from "@/features/teacher/components/teacher-planets";

// Which planet each page shows, as the decor/planet layers of its Figma frames name them (read
// 23/12, Light · EN). A planet changed in the code alone fails here; when the design changes,
// change its row. Left: desktop. Right: phone.

/** The parent's layers name the picture; the same planet may be square or cut (landing). */
const PARENT_ART: Record<string, string> = {
  "child/planet6": "orange",
  "child/planet-yellow": "yellow",
  "landing/planet-quran": "yellow",
};

const PARENT: Record<Exclude<PlanetPage, "terms">, [desktop: string, phone: string]> = {
  home: ["lilac saturn", "violet"],
  empty: ["lilac orange", "blue rose"],
  tasks: ["saturn", "blue"],
  growth: ["green yellow", "lilac"],
  addChild: ["coral", "green"],
  profile: ["pink yellow", "rose"],
  parentProfile: ["violet yellow", "orange"],
  report: ["moon pink", "green saturn"],
  subscription: ["violet yellow", "blue orange"],
  sessions: ["violet yellow", "blue orange"],
  notifications: ["violet yellow", "orange"],
  quran: ["moon violet", "crater"],
  weekly: ["blue", "yellow"],
  weeklyPending: ["lilac orange", "blue rose"],
};

/** The teacher's layers are numbered. */
const TEACHER_ART: Record<string, number> = {
  "landing/planet-faith": 1,
  "landing/planet-arabic": 2,
  "landing/planet-quran": 3,
  "landing/planet-akhlaq": 4,
  "landing/planet-future": 5,
};

const TEACHER: Record<TeacherPlanetPage, [desktop: string, tablet: string, phone: string]> = {
  home: ["3", "3 5", "2 4"],
  profile: ["1 3 4", "2 3 5", "1 4"],
  availability: ["3 5", "2 4 5", "1 3"],
  sessions: ["2 5", "1", "5"],
  noSessions: ["1 3 5", "2 4 5", "1 3"],
  pastSessions: ["1 2 4", "1 3 5", "4"],
  session: ["2 4 5", "3 5", "2"],
  reviews: ["2 3 5", "3 5", "1"],
  reviewSent: ["1 2 4", "4 5", "2 5"],
  noReviews: ["1 3 5", "3 4", "1 4"],
  notifications: ["2 3 5", "3 5", "1 3"],
  noNotifications: ["1 2 4", "2 4", "2 5"],
  settings: ["1 3 5", "1 3 4", "1 4"],
  recitation: ["1 2 4", "2 4 5", "1 4"],
  students: ["1 3 4", "1 2 4", "1 3"],
  student: ["1 3 5", "2 4 5", "1 4"],
};

/** The pictures drawn, each with the classes that say where it shows. */
function drawn(markup: string) {
  return [...markup.matchAll(/<img[^>]*>/g)].map(([img]) => ({
    art: /assets\/(.+?)\.webp/.exec(img)?.[1] ?? "",
    classes: (/class="([^"]*)"/.exec(img)?.[1] ?? "").split(" "),
  }));
}

const names = (list: (string | number)[]) => list.sort().join(" ");

describe("the planets behind the pages are the design's", () => {
  it.each(Object.entries(PARENT))("parent · %s", (page, [desktop, phone]) => {
    const planets = drawn(renderToStaticMarkup(<DashboardPlanets page={page as PlanetPage} />));
    const name = (art: string) => PARENT_ART[art] ?? art.replace("dashboard/planet-", "");
    const on = (small: boolean) =>
      names(
        planets.filter((p) => p.classes.includes("lg:hidden") === small).map((p) => name(p.art)),
      );
    expect([on(false), on(true)]).toEqual([desktop, phone]);
  });

  it.each(Object.entries(TEACHER))("teacher · %s", (page, sets) => {
    const planets = drawn(
      renderToStaticMarkup(<TeacherPlanets page={page as TeacherPlanetPage} />),
    );
    const on = (screen: string, not = "") =>
      names(
        planets
          .filter((p) => p.classes.includes(screen) && !p.classes.includes(not))
          .map((p) => TEACHER_ART[p.art] ?? p.art),
      );
    expect([on("xl:block"), on("lg:block"), on("lg:hidden")]).toEqual(sets);
  });
});
