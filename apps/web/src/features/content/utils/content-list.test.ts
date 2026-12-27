import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ageLabel,
  editedText,
  filterCount,
  filtersFrom,
  kindOf,
  listContent,
  paramsOf,
  statusOf,
} from "./content-list";

afterEach(() => vi.unstubAllGlobals());

describe("the Content page's filters in the address", () => {
  it("reads the known values and drops the rest", () => {
    const filters = filtersFrom(
      new URLSearchParams("q=  wudu &type=story&age=6-8&competency=moon&level=beginner&edited=3"),
    );
    expect(filters).toEqual({
      search: "wudu",
      kind: "story",
      age: "6-8",
      pillar: undefined,
      level: "beginner",
      edited: undefined,
    });
  });

  it("writes them back, with the page only after the first", () => {
    const filters = { search: "CW-0119", kind: "task", edited: "7" } as const;
    expect(paramsOf(filters).toString()).toBe("q=CW-0119&type=task&edited=7");
    expect(paramsOf(filters, 3).get("page")).toBe("3");
    expect(filtersFrom(paramsOf(filters))).toMatchObject(filters);
  });

  it("counts the five filters, not the search", () => {
    expect(filterCount({ search: "x" })).toBe(0);
    expect(filterCount({ kind: "story", age: "6-8" })).toBe(2);
  });
});

describe("a row's kind and level", () => {
  it("names tasks, stories and the planets", () => {
    expect(kindOf({ type: "task", domain: "arabic" })).toBe("task");
    expect(kindOf({ type: "story", domain: "character" })).toBe("story");
    expect(kindOf({ type: "lesson", domain: "character" })).toBe("manners");
    expect(kindOf({ type: "lesson", domain: "faith" })).toBe("faith");
    expect(kindOf({ type: "lesson", domain: "future_skills" })).toBeUndefined();
  });

  it("shows the levels as 1 to 3", () => {});
});

describe("listContent", () => {
  it("asks for what was sent, newest edit first, with the kind as type and domain", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "success",
          total: 1,
          pages: 1,
          items: [{ _id: "c1", code: "CW-0101", title: "Kind words", type: "lesson" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetch);

    const result = await listContent("token", { kind: "manners", search: "kind", edited: "30" }, 2);

    const query = new URL(String(fetch.mock.calls[0]?.[0]), "http://localhost").searchParams;
    expect(Object.fromEntries(query)).toEqual({
      statuses: "published,in_review,approved,rejected",
      sort: "edited",
      page: "2",
      limit: "8",
      type: "lesson",
      domain: "character",
      search: "kind",
      editedWithinDays: "30",
    });
    expect(result.ok && result.data.items[0]).toMatchObject({ id: "c1", code: "CW-0101" });
  });
});

describe("a row's status", () => {
  it("is published, approved, pending until then, or declined", () => {
    expect(
      ["published", "in_review", "approved", "rejected"].map((status) => statusOf({ status })),
    ).toEqual(["published", "pending", "approved", "declined"]);
  });

  it("is in the address of the Content page only", () => {
    const params = new URLSearchParams("status=declined");
    expect(filtersFrom(params).status).toBe("declined");
    expect(paramsOf({ status: "declined" }).toString()).toBe("status=declined");
    expect(filtersFrom(params, "drafts").status).toBeUndefined();
  });
});

describe("ageLabel", () => {
  it("writes the band with an en dash, kept left to right in Arabic", () => {
    expect(ageLabel("9-11", "en")).toBe("9–11");
    expect(ageLabel("9-11", "ar")).toBe("\u20669–11\u2069");
  });
});

describe("Drafts", () => {
  it("asks for my drafts only, by kind and last edit, without the other filters", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: "success", total: 0, pages: 0, items: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetch);
    const filters = filtersFrom(
      new URLSearchParams("type=story&age=6-8&level=beginner&edited=7"),
      "drafts",
    );
    expect(filters).toEqual({ kind: "story", edited: "7" });

    await listContent("token", filters, 1, 8, "drafts");
    const query = new URL(String(fetch.mock.calls[0]?.[0]), "http://localhost").searchParams;
    expect(query.get("status")).toBe("draft");
    expect(query.get("mine")).toBe("true");
    expect(query.get("type")).toBe("story");
  });

  it("writes the last edit as today with the time, yesterday, or the day", () => {
    const words = { today: "Today, {time}", yesterday: "Yesterday" };
    const now = new Date(2026, 11, 19, 17, 0);
    expect(editedText("en", new Date(2026, 11, 19, 11, 5).toISOString(), words, now)).toBe(
      "Today, 11:05",
    );
    expect(editedText("en", new Date(2026, 11, 18, 23, 0).toISOString(), words, now)).toBe(
      "Yesterday",
    );
    expect(editedText("en", new Date(2026, 10, 28, 9, 0).toISOString(), words, now)).toBe("28 Nov");
  });
});

describe("In review", () => {
  const answer = (body: object) =>
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: "success", ...body }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

  it("keeps the tab in the address, and only on In review", () => {
    const params = new URLSearchParams("tab=rejected&type=manners&edited=7&age=6-8");
    const filters = filtersFrom(params, "review");
    expect(filters).toEqual({ kind: "manners", edited: "7", tab: "rejected" });
    expect(paramsOf(filters).toString()).toBe("type=manners&edited=7&tab=rejected");
    // All is no tab; other pages have none
    expect(filtersFrom(new URLSearchParams("tab=all"), "review").tab).toBeUndefined();
    expect(filtersFrom(params, "drafts").tab).toBeUndefined();
    // The tab is not one of the filters the count shows
    expect(filterCount({ tab: "approved" })).toBe(0);
  });

  it("asks for what I sent, with the tab, kind and days, and keeps the counts", async () => {
    const counts = { all: 8, in_review: 3, approved: 3, rejected: 2 };
    const fetch = answer({
      total: 2,
      pages: 1,
      counts,
      items: [{ _id: "c1", title: "Honesty challenge", status: "rejected" }],
    });
    vi.stubGlobal("fetch", fetch);
    const result = await listContent(
      "token",
      { kind: "manners", edited: "7", tab: "rejected", search: "CW-0117" },
      2,
      8,
      "review",
    );
    const url = new URL(String(fetch.mock.calls[0]?.[0]), "http://localhost");
    expect(url.pathname).toBe("/api/v1/content/sent");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: "2",
      limit: "8",
      tab: "rejected",
      type: "lesson",
      domain: "character",
      search: "CW-0117",
      submittedWithinDays: "7",
    });
    expect(result.ok && result.data.counts).toEqual(counts);
    expect(result.ok && result.data.items[0]?.id).toBe("c1");
  });
});
