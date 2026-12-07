import { type AiFinding } from "@tibyan/contracts/ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type QuranSession } from "./quran-api";
import {
  ayahWords,
  clock,
  noticeSeen,
  rememberNotice,
  type SessionAction,
  sessionReducer,
  sessionSummary,
  startSession,
} from "./session-state";

const SESSION: QuranSession = {
  id: "s1",
  surah: 112,
  ayatInSurah: 4,
  status: "active",
  currentAyah: 1,
  secondsLeft: 600,
  forTeacher: [],
  tries: [],
};

const FINDING: AiFinding = {
  wordIndex: 2,
  category: "pronunciation",
  code: "ERR_PRON_HARAKA",
  confidence: 0.9,
  wordStartMs: 0,
  wordEndMs: 0,
  messageKey: "FEEDBACK_CHECK_HARAKA",
};

const run = (actions: SessionAction[], session = SESSION, seen = true) =>
  actions.reduce(sessionReducer, startSession(session, seen));

const RECORDED: SessionAction[] = [{ type: "record-started" }, { type: "record-stopped" }];

describe("startSession", () => {
  it("shows the AI notice before the child's first recording", () => {
    expect(startSession(SESSION, false).screen).toBe("notice");
    expect(run([{ type: "notice-accepted" }], SESSION, false).screen).toBe("ayah");
  });

  it("opens on the ayah once the notice was seen, or on the summary of a finished session", () => {
    expect(startSession(SESSION, true)).toMatchObject({ screen: "ayah", ayah: 1 });
    expect(startSession({ ...SESSION, status: "completed" }, true).screen).toBe("ended");
  });
});

describe("sessionReducer", () => {
  it("records, then checks", () => {
    expect(run([{ type: "record-started" }]).screen).toBe("recording");
    expect(run(RECORDED).screen).toBe("checking");
    expect(run([{ type: "record-started" }, { type: "record-cancelled" }]).screen).toBe("ayah");
  });

  it("asks for a parent when the microphone is refused, and records once it is on", () => {
    const off = run([{ type: "mic-denied" }]);
    expect(off.screen).toBe("mic-off");
    expect(sessionReducer(off, { type: "record-started" }).screen).toBe("recording");
  });

  it("moves to the next ayah after a correct recitation", () => {
    const moved = { ...SESSION, currentAyah: 2 };
    const correct = run([
      ...RECORDED,
      { type: "checked", decision: "accepted", findings: [], session: moved },
    ]);
    // The result is shown for the ayah just recited.
    expect(correct).toMatchObject({ screen: "correct", ayah: 1 });
    expect(sessionReducer(correct, { type: "next" })).toMatchObject({ screen: "ayah", ayah: 2 });
  });

  it("stays on the ayah and marks the words to practise after an error", () => {
    const wrong = run([
      ...RECORDED,
      { type: "checked", decision: "error", findings: [FINDING], session: SESSION },
    ]);
    expect(wrong).toMatchObject({ screen: "incorrect", ayah: 1, findings: [FINDING] });
    expect(sessionReducer(wrong, { type: "next" }).screen).toBe("incorrect");
    expect(sessionReducer(wrong, { type: "record-started" }).screen).toBe("recording");
  });

  it("sends an uncertain ayah to the teacher and moves on", () => {
    const moved = { ...SESSION, currentAyah: 2, forTeacher: [1] };
    const unsure = run([
      ...RECORDED,
      { type: "checked", decision: "uncertain", findings: [FINDING], session: moved },
    ]);
    expect(unsure).toMatchObject({ screen: "not-sure", findings: [] });
    expect(sessionReducer(unsure, { type: "next" }).ayah).toBe(2);
  });

  it("asks to record again when the recording was not clear", () => {
    const unclear = run([...RECORDED, { type: "record-again" }]);
    expect(unclear.screen).toBe("record-again");
    expect(sessionReducer(unclear, { type: "record-started" }).screen).toBe("recording");
  });

  it("goes back to the ayah when the recording could not be sent", () => {
    expect(run([...RECORDED, { type: "failed" }])).toMatchObject({ screen: "ayah", failed: true });
  });

  it("ends after the last ayah, or when the time is over", () => {
    const done = { ...SESSION, status: "completed" as const, currentAyah: 4 };
    const last = run([
      ...RECORDED,
      { type: "checked", decision: "accepted", findings: [], session: done },
    ]);
    expect(sessionReducer(last, { type: "next" }).screen).toBe("ended");

    const timeUp = run([{ type: "record-started" }, { type: "ended" }]);
    expect(timeUp.screen).toBe("ended");
    expect(sessionReducer(timeUp, { type: "record-started" }).screen).toBe("ended");
  });
});

describe("ayahWords", () => {
  it("marks the words the checker found, counting from 1", () => {
    expect(ayahWords("alif  baa taa", [FINDING])).toEqual([
      { word: "alif", practise: false },
      { word: "baa", practise: true },
      { word: "taa", practise: false },
    ]);
  });
});

describe("sessionSummary", () => {
  it("counts the ayat done, the ayat to practise and those sent to the teacher", () => {
    const tries = [
      { ayah: 1, decision: "error" as const },
      { ayah: 1, decision: "error" as const },
      { ayah: 1, decision: "accepted" as const },
      { ayah: 2, decision: "uncertain" as const },
    ];
    expect(sessionSummary({ ...SESSION, currentAyah: 3, tries, forTeacher: [2] })).toEqual({
      completed: 2,
      needPractice: 1,
      forTeacher: 1,
    });
    expect(sessionSummary({ ...SESSION, status: "completed", currentAyah: 4 }).completed).toBe(4);
  });
});

describe("clock", () => {
  it("shows minutes and seconds", () => {
    expect(clock(600)).toBe("10:00");
    expect(clock(588)).toBe("9:48");
    expect(clock(59.6)).toBe("0:59");
    expect(clock(-3)).toBe("0:00");
  });
});

describe("the AI notice", () => {
  // Tests run in Node, which has no localStorage: an in-memory stand-in with the same methods.
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is remembered per child", () => {
    expect(noticeSeen("c1")).toBe(false);
    rememberNotice("c1");
    rememberNotice("c1");
    expect(noticeSeen("c1")).toBe(true);
    expect(noticeSeen("c2")).toBe(false);
  });
});
