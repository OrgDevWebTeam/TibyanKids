import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_MISSION,
  type MissionForm,
  draftProblems,
  missionBody,
  missionProblems,
  saveMission,
} from "./add-content";

afterEach(() => vi.unstubAllGlobals());

const WHOLE: MissionForm = {
  title: " Smile at a neighbour ",
  taskText: "Smile and say salam to a neighbour.",
  arabicTitle: "ابتسم لجارك",
  arabicTask: "ابتسم وسلّم على أحد جيرانك.",
  competencies: ["character", "faith"],
  age: "6-8",
  planet: "faith",
  daily: false,
  date: "2026-12-22",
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
    expect(missionProblems({ ...WHOLE, arabicTitle: "  ", planet: null, date: null })).toEqual([
      "arabicTitle",
      "planet",
      "date",
    ]);
    expect(missionProblems(WHOLE)).toEqual([]);
  });

  it("needs only the English title and the planet for a draft", () => {
    expect(draftProblems(EMPTY_MISSION)).toEqual(["title", "planet"]);
    expect(draftProblems({ ...EMPTY_MISSION, title: "Smile", planet: "arabic" })).toEqual([]);
  });
});

describe("the mission the API gets", () => {
  it("makes the planet the main pillar and sends both languages", () => {
    expect(missionBody(WHOLE)).toEqual({
      title: "Smile at a neighbour",
      type: "task",
      ageBand: "6-8",
      language: "en",
      domain: "faith",
      pillars: ["faith", "character"],
      taskText: "Smile and say salam to a neighbour.",
      arabic: { title: "ابتسم لجارك", taskText: "ابتسم وسلّم على أحد جيرانك." },
      daily: false,
      taskDate: "2026-12-22",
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
