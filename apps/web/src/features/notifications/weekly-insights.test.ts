import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDay, formatWeek, getWeeklyInsight, listInsightWeeks } from "./weekly-insights";

afterEach(() => {
  vi.unstubAllGlobals();
});

function answer(body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("getWeeklyInsight", () => {
  it("asks for the last finished week, and keeps only what the screens show", async () => {
    const fetchMock = answer({
      status: "success",
      insight: {
        id: "w1",
        from: "2026-11-30",
        to: "2026-12-06",
        evidenceStatus: "sufficient",
        progress: [{ en: "Completed activities: 4", ar: "الأنشطة المكتملة: 4" }],
        consistency: [],
        reinforcement: [],
        recommendedActions: [
          {
            en: "Suggested family activity: Plant a seed",
            ar: "نشاط أسري مقترح: Plant a seed",
            contentId: "c1",
            reasonRule: "rotate",
            rulesVersion: "1",
          },
        ],
        message: null,
      },
    });

    const result = await getWeeklyInsight("t", "child 1");

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("/api/v1/children/child%201/insights/weekly");
    expect(result.ok && result.data?.recommendedActions).toEqual([
      {
        en: "Suggested family activity: Plant a seed",
        ar: "نشاط أسري مقترح: Plant a seed",
        contentId: "c1",
      },
    ]);
  });

  it("asks for a chosen week, and gives null when it has no report", async () => {
    const fetchMock = answer({ status: "success", insight: null });

    const result = await getWeeklyInsight("t", "c", { from: "2026-11-23", to: "2026-11-29" });

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("/api/v1/children/c/insights/weekly?from=2026-11-23&to=2026-11-29");
    expect(result).toEqual({ ok: true, data: null });
  });
});

describe("listInsightWeeks", () => {
  it("asks for 12 weeks unless told otherwise", async () => {
    const weeks = [
      { from: "2026-11-30", to: "2026-12-06", hasReport: false, evidenceStatus: null },
    ];
    const fetchMock = answer({ status: "success", weeks });

    const result = await listInsightWeeks("t", "c");

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("/api/v1/children/c/insights/weekly/history?weeks=12");
    expect(result).toEqual({ ok: true, data: weeks });
  });
});

describe("formatDay", () => {
  it("writes the day first, the same day in every time zone", () => {
    expect(formatDay("en", "2026-11-23")).toBe("23 Nov 2026");
    expect(formatDay("ar", "2026-11-29")).toBe("29 نوفمبر 2026");
  });
});

describe("formatWeek", () => {
  it("writes the week's first and last day, without the year", () => {
    const week = { from: "2026-11-16", to: "2026-11-22" };
    expect(formatWeek("en", week)).toBe("16 Nov–22 Nov");
    expect(formatWeek("ar", week)).toBe("16 نوفمبر–22 نوفمبر");
  });
});
