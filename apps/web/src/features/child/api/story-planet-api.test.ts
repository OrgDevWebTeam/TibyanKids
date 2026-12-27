import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  REPORT_MAX,
  getLatestVideoStory,
  getVideoStory,
  reportStory,
  toVideoStory,
} from "./story-planet-api";
import { keepStoryPlace, storyPlace, videoTime } from "@/features/child/utils/story-place";

const story = (id: string, format?: string, domain = "future_skills") => ({
  _id: id,
  title: `Story ${id}`,
  type: "story",
  domain,
  ...(format ? { material: { format } } : {}),
});

function answer(body: unknown, status = 200) {
  const fetched = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

afterEach(() => vi.unstubAllGlobals());

describe("the Story planet's stories", () => {
  it("plays a story with a video only, and leaves manners stories to their planet", () => {
    expect(toVideoStory(story("a", "video"))).toEqual({ id: "a", title: "Story a" });
    expect(toVideoStory(story("a", "text"))).toBeNull();
    expect(toVideoStory(story("a"))).toBeNull();
    expect(toVideoStory(story("a", "video", "character"))).toBeNull();
    // One uploaded in Add content, once it is ready
    const uploaded = (status: string) => ({ ...story("a"), video: { status } });
    expect(toVideoStory(uploaded("ready"))).toEqual({ id: "a", title: "Story a" });
    expect(toVideoStory(uploaded("processing"))).toBeNull();
  });

  it("takes the newest Future skills story that has a video", async () => {
    const fetched = answer({
      items: [story("new", "text"), story("mid", "video"), story("old", "video")],
    });
    const result = await getLatestVideoStory("token", "child-1");
    expect(result).toEqual({ ok: true, data: { id: "mid", title: "Story mid" } });
    const url = new URL(String(fetched.mock.calls[0]?.[0]), "http://localhost");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      childId: "child-1",
      type: "story",
      domain: "future_skills",
      limit: "100",
    });
  });

  it("goes on to the next story once one is finished, and repeats the newest when all are", async () => {
    const done = (id: string) => ({ ...story(id, "video"), done: true });
    answer({ items: [done("new"), { ...story("mid", "video"), done: false }] });
    expect(await getLatestVideoStory("token", "child-1")).toMatchObject({ data: { id: "mid" } });
    answer({ items: [done("new"), done("old")] });
    expect(await getLatestVideoStory("token", "child-1")).toMatchObject({ data: { id: "new" } });
  });

  it("has none when no story has a video, and passes a failure on", async () => {
    answer({ items: [story("a", "slides")] });
    expect(await getLatestVideoStory("token", "child-1")).toEqual({ ok: true, data: null });
    answer({}, 404);
    expect(await getVideoStory("token", "child-1", "gone")).toMatchObject({
      ok: false,
      error: { kind: "not-found" },
    });
  });

  it("reports the problem and its time together, within the API's limit", async () => {
    const fetched = answer({ report: {} }, 201);
    await reportStory("token", "a", "  A picture that felt scary ", "At 1:24 in the video");
    expect(JSON.parse(String(fetched.mock.calls[0]?.[1]?.body))).toEqual({
      reason: "other",
      details: "A picture that felt scary\nAt 1:24 in the video",
    });
    await reportStory("token", "a", "x".repeat(600), "At 0:01");
    const body = JSON.parse(String(fetched.mock.calls[1]?.[1]?.body)) as { details: string };
    expect(body.details).toHaveLength(REPORT_MAX);
  });
});

describe("the place in the video", () => {
  // Tests run in Node, which has no localStorage
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (name: string) => values.get(name) ?? null,
      setItem: (name: string, value: string) => void values.set(name, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is kept for each child and story, and forgotten at 0", () => {
    keepStoryPlace("child-1", "a", 84.6);
    expect(storyPlace("child-1", "a")).toBe(84.6);
    expect(storyPlace("child-2", "a")).toBe(0);
    keepStoryPlace("child-1", "a", 0);
    expect(storyPlace("child-1", "a")).toBe(0);
  });

  it("reads as minutes and seconds", () => {
    expect([0, 9.9, 84, 600, Number.NaN].map(videoTime)).toEqual([
      "0:00",
      "0:09",
      "1:24",
      "10:00",
      "0:00",
    ]);
  });
});
