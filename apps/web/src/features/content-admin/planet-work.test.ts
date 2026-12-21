import { describe, expect, it } from "vitest";
import { type ContentRow } from "./content-list";
import { onPlanets, planetOfRow } from "./planet-work";

// What each planet shows besides its lessons (synthetic data).

const row = (id: string, more: Partial<ContentRow>): ContentRow => ({
  id,
  title: `Synthetic ${id}`,
  type: "task",
  domain: "faith",
  ageBand: "6-8",
  level: "beginner",
  status: "published",
  updatedAt: "2026-12-20T10:00:00.000Z",
  ...more,
});
const ids = (rows: ContentRow[]) => rows.map(({ id }) => id);

describe("planetOfRow", () => {
  it("is the content's own planet; stories and their tasks are on the Story planet", () => {
    expect(planetOfRow({ type: "lesson", domain: "faith" })).toBe("faith");
    expect(planetOfRow({ type: "task", domain: "character" })).toBe("character");
    expect(planetOfRow({ type: "story", domain: "character" })).toBe("story");
    expect(planetOfRow({ type: "task", domain: "future_skills" })).toBe("story");
    expect(planetOfRow({ type: "lesson" })).toBeNull();
    // A task on no planet
    expect(planetOfRow({ type: "task" })).toBe("family");
  });
});

describe("onPlanets", () => {
  it("puts tasks and what waits for review on their planet", () => {
    const work = onPlanets(
      [row("t1", {}), row("t2", { domain: "quran" }), row("t3", { domain: undefined })],
      [row("l1", { type: "lesson", domain: "character", status: "in_review" })],
    );
    expect(ids(work.faith.tasks)).toEqual(["t1"]);
    expect(ids(work.quran.tasks)).toEqual(["t2"]);
    expect(ids(work.family.tasks)).toEqual(["t3"]);
    expect(ids(work.character.waiting)).toEqual(["l1"]);
    expect(work.arabic).toEqual({ tasks: [], waiting: [] });
  });

  it("shows a waiting story once, but its second task on that task's own planet", () => {
    const story = { id: "s1", title: "A story", status: "in_review", after: true };
    const work = onPlanets(
      [],
      [
        row("s1", { type: "story", domain: "future_skills" }),
        row("own", { domain: "future_skills", story }),
        row("second", { domain: "faith", story: { ...story, after: false } }),
        // A task sent alone for a story that is already published
        row("late", { domain: "future_skills", story: { ...story, id: "s2" } }),
      ],
    );
    expect(ids(work.story.waiting)).toEqual(["s1", "late"]);
    expect(ids(work.faith.waiting)).toEqual(["second"]);
  });
});
