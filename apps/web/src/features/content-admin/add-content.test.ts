import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_MISSION,
  type MissionForm,
  draftProblems,
  missionBody,
  missionProblems,
  onPlanet,
  saveMission,
} from "./add-content";

afterEach(() => vi.unstubAllGlobals());

const WHOLE: MissionForm = {
  title: " Smile at a neighbour ",
  taskText: "Smile and say salam to a neighbour.",
  arabicTitle: "ابتسم لجارك",
  arabicTask: "ابتسم وسلّم على أحد جيرانك.",
  planet: "character",
  competencies: ["character", "faith"],
  ages: ["6-8", "9-11"],
  level: "intermediate",
  starter: false,
  dates: ["2026-12-22", "2026-12-24"],
  link: null,
};

describe("what a mission lacks", () => {
  it("lists everything, in the form's order, for review", () => {
    expect(missionProblems(EMPTY_MISSION)).toEqual([
      "title",
      "taskText",
      "arabicTitle",
      "arabicTask",
      "planet",
      "date",
    ]);
    expect(missionProblems({ ...WHOLE, arabicTitle: "  ", ages: [], dates: [] })).toEqual([
      "arabicTitle",
      "age",
      "date",
    ]);
    expect(missionProblems(WHOLE)).toEqual([]);
    // A starter task has no day
    expect(missionProblems({ ...WHOLE, starter: true, dates: [] })).toEqual([]);
  });

  it("needs only the English title, a planet and an age band for a draft", () => {
    expect(draftProblems(EMPTY_MISSION)).toEqual(["title", "planet"]);
    const started = { ...EMPTY_MISSION, planet: "faith" } as const;
    expect(draftProblems({ ...started, title: "Smile", ages: [] })).toEqual(["age"]);
    expect(draftProblems({ ...started, title: "Smile" })).toEqual([]);
  });
});

describe("the mission the API gets", () => {
  it("sends both languages, every age band and every day", () => {
    expect(missionBody(WHOLE)).toEqual({
      title: "Smile at a neighbour",
      type: "task",
      ageBand: "6-8",
      ageBands: ["6-8", "9-11"],
      level: "intermediate",
      language: "en",
      domain: "character",
      pillars: ["character", "faith"],
      taskText: "Smile and say salam to a neighbour.",
      arabic: { title: "ابتسم لجارك", taskText: "ابتسم وسلّم على أحد جيرانك." },
      starter: false,
      taskDates: ["2026-12-22", "2026-12-24"],
      link: null,
    });
  });

  it("is on the planet of what completes it, and has no day when it is a starter", () => {
    const story = missionBody({
      ...WHOLE,
      link: { kind: "content", id: "s1", planet: "future_skills" },
    });
    expect(story).toMatchObject({
      domain: "future_skills",
      pillars: ["future_skills", "character", "faith"],
      link: { kind: "content", contentRoot: "s1" },
    });
    const quran = missionBody({ ...WHOLE, starter: true, link: { kind: "quran" } });
    expect(quran).toMatchObject({
      domain: "quran",
      link: { kind: "quran" },
      starter: true,
      taskDates: [],
    });
    // Linked content brings its planet, so none has to be chosen
    expect(missionProblems({ ...WHOLE, planet: null, link: { kind: "arabic" } })).toEqual([]);
  });

  it("moves to another planet, which takes the old one's place among the competencies", () => {
    const moved = { ...WHOLE, ...onPlanet(WHOLE, "quran") };
    expect(moved.competencies).toEqual(["quran", "faith"]);
    expect(missionBody(moved)).toMatchObject({ domain: "quran", pillars: ["quran", "faith"] });
  });

  it("is on no planet as a family task", () => {
    const family = { ...WHOLE, ...onPlanet(WHOLE, "family") };
    expect(missionProblems(family)).toEqual([]);
    expect(missionBody(family)).toMatchObject({ domain: null, pillars: ["faith"] });
    expect(missionBody({ ...family, ...onPlanet(family, "quran") })).toMatchObject({
      domain: "quran",
      pillars: ["quran", "faith"],
    });
  });

  it("sends an empty field as nothing", () => {
    const body = missionBody({ ...WHOLE, taskText: " ", arabicTitle: "" });
    expect(body.taskText).toBeNull();
    expect(body.arabic.title).toBeNull();
  });

  it("creates it the first time, then changes it without its type", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ content: { _id: "m1", updatedAt: "2026-12-19T10:00:00Z" } }),
          {
            status: 201,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const first = await saveMission("token", WHOLE, null);
    expect(first).toEqual({ ok: true, data: { id: "m1", savedAt: "2026-12-19T10:00:00Z" } });
    await saveMission("token", WHOLE, "m1");

    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]?.[0]).toMatch(/\/api\/v1\/content$/);
    expect(calls[0]?.[1].method).toBe("POST");
    expect(calls[1]?.[0]).toMatch(/\/api\/v1\/content\/m1$/);
    expect(calls[1]?.[1].method).toBe("PATCH");
    expect(JSON.parse(String(calls[1]?.[1].body))).not.toHaveProperty("type");
  });
});
