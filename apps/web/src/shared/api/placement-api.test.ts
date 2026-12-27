import { afterEach, describe, expect, it, vi } from "vitest";
import { type OpenPlacement, readPlacement, toPlacementState } from "./placement-api";

const OPEN: OpenPlacement = {
  id: "p1",
  track: "quran",
  status: "in_progress",
  item: {
    code: "QP-TEST-1",
    kind: "read_ayah",
    step: "passage",
    prompt: { ar: "اقرأ", en: "Read" },
    seconds: 55,
    readAgain: false,
    unclear: null,
    offerWithoutMicrophone: false,
  },
};

describe("toPlacementState", () => {
  it("gives an open test as it is", () => {
    expect(toPlacementState({ placement: OPEN })).toEqual(OPEN);
  });

  it("gives what follows a part, with no level until the end", () => {
    const done = { id: "p1", track: "arabic", status: "completed", next: "quran" } as const;
    expect(toPlacementState({ placement: done, reward: { xp: 10 } })).toEqual({
      ...done,
      level: null,
      xp: 10,
    });
  });

  it("gives the level by name at the end", () => {
    const done = { id: "p2", track: "quran", status: "completed", next: null } as const;
    expect(toPlacementState({ placement: { ...done, level: "intermediate" } })).toEqual({
      ...done,
      level: "intermediate",
      xp: 0,
    });
  });
});

describe("readPlacement", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The forms sent, with the first `failures` requests lost on the way. */
  function stubFetch(failures = 0) {
    const forms: FormData[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: FormData }) => {
      forms.push(init.body);
      if (forms.length <= failures) throw new TypeError("offline");
      return new Response(JSON.stringify({ placement: OPEN }));
    });
    return forms;
  }

  it("sends the reading with an id of its own", async () => {
    const forms = stubFetch();
    const sent = await readPlacement("t", "c", "p1", "QP-TEST-1", new Blob(["x"]));
    expect(sent).toEqual({ ok: true, data: OPEN });
    expect(forms).toHaveLength(1);
    expect([...forms[0]!.keys()].sort()).toEqual(["audio", "clientAttemptId"]);
  });

  it("says when no reading came, without any audio", async () => {
    const forms = stubFetch();
    await readPlacement("t", "c", "p1", "QP-TEST-1", null);
    expect(forms[0]!.get("timedOut")).toBe("true");
    expect(forms[0]!.has("audio")).toBe(false);
  });

  it("goes on without the microphone, with no audio and no time-out", async () => {
    const forms = stubFetch();
    await readPlacement("t", "c", "p1", "QP-TEST-1", null, { withoutMicrophone: true });
    expect([...forms[0]!.keys()].sort()).toEqual(["clientAttemptId", "withoutMicrophone"]);
    expect(forms[0]!.get("withoutMicrophone")).toBe("true");
  });

  it("tries a lost connection once more, under the same id", async () => {
    const forms = stubFetch(1);
    expect((await readPlacement("t", "c", "p1", "QP-TEST-1", null)).ok).toBe(true);
    expect(forms).toHaveLength(2);
    expect(forms[1]!.get("clientAttemptId")).toBe(forms[0]!.get("clientAttemptId"));

    const lost = stubFetch(5);
    expect((await readPlacement("t", "c", "p1", "QP-TEST-1", null)).ok).toBe(false);
    expect(lost).toHaveLength(2);
  });
});
