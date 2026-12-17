import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addRecommendedTask,
  formatDay,
  formatWeek,
  getWeeklyInsight,
  listInsightWeeks,
} from "./weekly-insights";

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
        minutes: null,
        domain: null,
        competencies: [],
      },
    ]);
    expect(result.ok && result.data?.averageMinutes).toBeNull();
  });

  it("keeps the minutes a day and each activity's minutes, domain and competencies", async () => {
    answer({
      status: "success",
      insight: {
        id: "w4",
        from: "2026-11-23",
        to: "2026-11-29",
        evidenceStatus: "sufficient",
        learningTime: { totalMinutes: 90, learningDays: 5, averageMinutes: 18, days: [] },
        progress: [],
        consistency: [],
        reinforcement: [],
        recommendedActions: [
          {
            en: "Letters",
            ar: "الحروف",
            contentId: "c1",
            minutes: 5,
            domain: "arabic",
            competencies: [{ code: "AR-1", name: { en: "Letters", ar: "الحروف" } }],
          },
          { en: "Gone", ar: "محذوف", contentId: "c2", minutes: null, domain: null },
        ],
        message: null,
      },
    });
    const result = await getWeeklyInsight("t", "c");
    expect(result.ok && result.data?.averageMinutes).toBe(18);
    expect(result.ok && result.data?.recommendedActions).toEqual([
      {
        en: "Letters",
        ar: "الحروف",
        contentId: "c1",
        minutes: 5,
        domain: "arabic",
        competencies: [{ en: "Letters", ar: "الحروف" }],
      },
      {
        en: "Gone",
        ar: "محذوف",
        contentId: "c2",
        minutes: null,
        domain: null,
        competencies: [],
      },
    ]);
  });

  it("keeps a reinforcement's detail line only when it is there in both languages", async () => {
    answer({
      status: "success",
      insight: {
        id: "w6",
        from: "2026-11-23",
        to: "2026-11-29",
        evidenceStatus: "sufficient",
        progress: [],
        consistency: [],
        reinforcement: [
          { en: "One", ar: "واحد", detail: { en: "4 of 10 words", ar: "4 من 10 كلمات" } },
          { en: "Two", ar: "اثنان", detail: { en: "Only English" } },
          { en: "Three", ar: "ثلاثة" },
        ],
        recommendedActions: [],
        message: null,
      },
    });
    const result = await getWeeklyInsight("t", "c");
    expect(result.ok && result.data?.reinforcement).toEqual([
      { en: "One", ar: "واحد", detail: { en: "4 of 10 words", ar: "4 من 10 كلمات" } },
      { en: "Two", ar: "اثنان", detail: null },
      { en: "Three", ar: "ثلاثة", detail: null },
    ]);
  });

  it("gives no minutes a day for a week without learning", async () => {
    answer({
      status: "success",
      insight: {
        id: "w5",
        from: "2026-11-23",
        to: "2026-11-29",
        evidenceStatus: "limited",
        learningTime: { totalMinutes: 0, learningDays: 0, averageMinutes: 0, days: [] },
        progress: [],
        consistency: [],
        reinforcement: [],
        recommendedActions: [],
        message: null,
      },
    });
    const result = await getWeeklyInsight("t", "c");
    expect(result.ok && result.data?.averageMinutes).toBeNull();
  });

  it("keeps the summary and the days, and gives null for what an older report lacks", async () => {
    answer({
      status: "success",
      insight: {
        id: "w2",
        from: "2026-11-29",
        to: "2026-12-05",
        evidenceStatus: "sufficient",
        summaryTitle: { en: "A Week of Varied Learning", ar: "أسبوع من التعلم المتنوع" },
        summary: { en: "Layla explored.", ar: "تنوعت تجربة ليلى." },
        dailyActivity: [{ date: "2026-11-29", active: true, minutes: 9 }],
        progress: [],
        consistency: [],
        reinforcement: [],
        recommendedActions: [],
        message: null,
      },
    });
    const result = await getWeeklyInsight("t", "c");
    expect(result.ok && result.data?.summaryTitle?.en).toBe("A Week of Varied Learning");
    expect(result.ok && result.data?.dailyActivity).toEqual([{ date: "2026-11-29", active: true }]);

    answer({
      status: "success",
      insight: {
        id: "w0",
        from: "2026-11-22",
        to: "2026-11-28",
        evidenceStatus: "limited",
        progress: [],
        consistency: [],
        reinforcement: [],
        recommendedActions: [],
        message: null,
      },
    });
    const older = await getWeeklyInsight("t", "c");
    expect(older.ok && older.data).toMatchObject({
      summaryTitle: null,
      summary: null,
      dailyActivity: null,
      subjectPercentages: null,
    });
  });

  it("keeps each domain's percentage and change", async () => {
    answer({
      status: "success",
      insight: {
        id: "w3",
        from: "2026-11-23",
        to: "2026-11-29",
        evidenceStatus: "sufficient",
        subjectPercentages: [
          { domain: "faith", percentage: 80, previousPercentage: 75, change: 5, trend: "improved" },
          {
            domain: "character",
            percentage: 72,
            previousPercentage: 80,
            change: -8,
            trend: "declined",
          },
          { domain: "arabic", percentage: null, previousPercentage: 40, change: null, trend: null },
        ],
        progress: [],
        consistency: [],
        reinforcement: [],
        recommendedActions: [],
        message: null,
      },
    });
    const result = await getWeeklyInsight("t", "c");
    expect(result.ok && result.data?.subjectPercentages).toEqual([
      { domain: "faith", percentage: 80, change: 5, trend: "improved" },
      { domain: "character", percentage: 72, change: -8, trend: "declined" },
      { domain: "arabic", percentage: null, change: null, trend: null },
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

describe("addRecommendedTask", () => {
  it("posts the report's activity and reads what the API answered", async () => {
    const fetchMock = answer({ status: "success", assignmentId: "a1", duplicate: false });
    expect(await addRecommendedTask("t", "c 1", "w1", "k1")).toBe("added");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/children/c%201/insights/weekly/w1/tasks/k1");
    expect(init.method).toBe("POST");

    answer({ status: "success", assignmentId: "a1", duplicate: true });
    expect(await addRecommendedTask("t", "c", "w1", "k1")).toBe("already-added");
  });

  it("tells a withdrawn activity from a failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "Gone" }), { status: 409 })),
    );
    expect(await addRecommendedTask("t", "c", "w1", "k1")).toBe("gone");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "No" }), { status: 500 })),
    );
    expect(await addRecommendedTask("t", "c", "w1", "k1")).toBe("failed");
  });
});
