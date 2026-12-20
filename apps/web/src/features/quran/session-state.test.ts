import { type AiFinding } from "@tibyan/contracts/ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type QuranSession } from "./quran-api";
import {
  ayahWords,
  clock,
  lastTryNext,
  noticeSeen,
  practisedWords,
  rememberNotice,
  type SessionAction,
  sessionReducer,
  sessionScore,
  startSession,
  wordAt,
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
  unclearTries: [],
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

  it("opens on the ayah once the notice was seen, or on the celebration of a finished session", () => {
    expect(startSession(SESSION, true)).toMatchObject({ screen: "ayah", ayah: 1 });
    expect(startSession({ ...SESSION, status: "completed" }, true).screen).toBe("ended");
  });
});

describe("listening first", () => {
  it("opens each ayah on listening when the recitation plays, and unlocks Record once heard", () => {
    const first = startSession(SESSION, false, true);
    const listen = sessionReducer(first, { type: "notice-accepted" });
    expect(listen.screen).toBe("listen-first");
    expect(sessionReducer(listen, { type: "record-started" }).screen).toBe("listen-first");
    expect(sessionReducer(listen, { type: "listened" }).screen).toBe("ayah");
    expect(startSession(SESSION, true, true).screen).toBe("listen-first");
  });

  it("opens the next ayah on listening too", () => {
    const moved = { ...SESSION, currentAyah: 2 };
    const correct = [
      { type: "listened" },
      ...RECORDED,
      { type: "checked", decision: "accepted", findings: [], session: moved },
    ] satisfies SessionAction[];
    const state = correct.reduce(sessionReducer, startSession(SESSION, true, true));
    expect(sessionReducer(state, { type: "next" })).toMatchObject({
      screen: "listen-first",
      ayah: 2,
    });
  });

  it("ignores a recitation ending on any other screen", () => {
    expect(run([{ type: "listened" }]).screen).toBe("ayah");
    expect(run([{ type: "record-started" }, { type: "listened" }]).screen).toBe("recording");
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

  it("marks nothing on a correct recitation, even a finding for the teacher", () => {
    const moved = { ...SESSION, currentAyah: 2 };
    const teacher = {
      ...FINDING,
      code: "ERR_PRON_LETTER_SUB" as const,
      messageKey: "FEEDBACK_TEACHER_REVIEW",
    };
    const correct = run([
      ...RECORDED,
      { type: "checked", decision: "accepted", findings: [teacher], session: moved },
    ]);
    expect(correct).toMatchObject({ screen: "correct", findings: [] });
  });

  it("keeps a short madd on a correct ayah, as a hint to colour its word", () => {
    const moved = { ...SESSION, currentAyah: 2 };
    const madd = {
      ...FINDING,
      category: "tajweed" as const,
      code: "ERR_TAJ_MADD_SHORT" as const,
      messageKey: "FEEDBACK_MADD_REMINDER",
    };
    const teacher = { ...FINDING, messageKey: "FEEDBACK_TEACHER_REVIEW" };
    const correct = run([
      ...RECORDED,
      { type: "checked", decision: "accepted", findings: [teacher, madd], session: moved },
    ]);
    expect(correct).toMatchObject({ screen: "correct", findings: [madd] });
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

  it("asks for the ayah again when the checker is not sure, with no word it is not sure enough of", () => {
    const stayed = {
      ...SESSION,
      tries: [{ ayah: 1, decision: "uncertain" as const, aiFailed: false }],
    };
    const unsure = run([
      ...RECORDED,
      { type: "checked", decision: "uncertain", findings: [FINDING], session: stayed },
    ]);
    expect(unsure).toMatchObject({ screen: "read-again", ayah: 1, findings: [] });
    expect(sessionReducer(unsure, { type: "next" }).screen).toBe("read-again");
    expect(sessionReducer(unsure, { type: "record-started" }).screen).toBe("recording");
  });

  it("marks every word the checker suspects, and every sure haraka, on an unsure try", () => {
    const stayed = {
      ...SESSION,
      tries: [{ ayah: 1, decision: "uncertain" as const, aiFailed: false }],
    };
    const word = (wordIndex: number, confidence: number): AiFinding => ({
      ...FINDING,
      wordIndex,
      confidence,
      category: "memorization",
      code: "ERR_MEM_SUBSTITUTION",
      messageKey: "FEEDBACK_WORD_DIFFERENT",
    });
    const haraka = { ...FINDING, wordIndex: 5, confidence: 0.99 };
    const unsure = run([
      ...RECORDED,
      {
        type: "checked",
        decision: "uncertain",
        findings: [word(1, 0.85), word(3, 0.93), word(4, 0.5), FINDING, haraka],
        session: stayed,
      },
    ]);
    expect(unsure.screen).toBe("read-again");
    expect(unsure.findings).toEqual([word(1, 0.85), word(3, 0.93), haraka]);
  });

  it("sends the ayah to the teacher and moves on when the AI gave no answer", () => {
    const moved = {
      ...SESSION,
      currentAyah: 2,
      forTeacher: [1],
      tries: [{ ayah: 1, decision: "uncertain" as const, aiFailed: true }],
    };
    const unsure = run([
      ...RECORDED,
      { type: "checked", decision: "uncertain", findings: [], session: moved },
    ]);
    expect(unsure).toMatchObject({ screen: "not-sure", findings: [] });
    expect(sessionReducer(unsure, { type: "next" }).ayah).toBe(2);
  });

  it("moves on after the third try when the last one was unsure", () => {
    const unsure = { ayah: 1, decision: "uncertain" as const, aiFailed: false };
    const moved = { ...SESSION, currentAyah: 2, forTeacher: [1], tries: [unsure, unsure, unsure] };
    const state = run([
      ...RECORDED,
      { type: "checked", decision: "uncertain", findings: [], session: moved },
    ]);
    expect(state).toMatchObject({ screen: "moved-on", ayah: 1, endedAs: "uncertain" });
  });

  it("moves on after the third wrong try, when the API sent the ayah to the teacher", () => {
    const moved = { ...SESSION, currentAyah: 2, forTeacher: [1] };
    const state = run([
      ...RECORDED,
      { type: "checked", decision: "error", findings: [FINDING], session: moved },
    ]);
    expect(state).toMatchObject({ screen: "moved-on", ayah: 1, findings: [], endedAs: "error" });
    expect(sessionReducer(state, { type: "next" })).toMatchObject({ screen: "ayah", ayah: 2 });
  });

  it("asks to record again when the recording was not clear", () => {
    const unclear = run([...RECORDED, { type: "record-again" }]);
    expect(unclear.screen).toBe("record-again");
    expect(sessionReducer(unclear, { type: "record-started" }).screen).toBe("recording");
  });

  it("keeps the session that counted the unclear recording", () => {
    const counted = { ...SESSION, unclearTries: [{ ayah: 1 }] };
    const unclear = run([...RECORDED, { type: "record-again", session: counted }]);
    expect(unclear).toMatchObject({ screen: "record-again", session: counted });
  });

  it("moves on after the last unclear try, with the ayah for the teacher", () => {
    const movedOn = { ...SESSION, currentAyah: 2, forTeacher: [1] };
    const unclear = run([...RECORDED, { type: "record-again", session: movedOn }]);
    expect(unclear).toMatchObject({ screen: "moved-on", ayah: 1, endedAs: "unclear" });
    expect(sessionReducer(unclear, { type: "next" })).toMatchObject({ screen: "ayah", ayah: 2 });
  });

  it("scores the session: the ayat recited, and those read right", () => {
    expect(sessionScore(SESSION)).toBeUndefined();
    const tried = (ayah: number, decision: "accepted" | "error" | "uncertain") => ({
      ayah,
      decision,
      aiFailed: false,
    });
    const session = {
      ...SESSION,
      tries: [tried(1, "error"), tried(1, "accepted"), tried(2, "error"), tried(3, "uncertain")],
      unclearTries: [{ ayah: 4 }],
    };
    expect(sessionScore(session)).toEqual({ right: 1, total: 4 });
  });

  it("goes back to the ayah when the recording could not be sent", () => {
    expect(run([...RECORDED, { type: "failed" }])).toMatchObject({ screen: "ayah", failed: true });
  });

  it("ends after the last ayah, or when the time is over", () => {
    const done = { ...SESSION, status: "completed" as const, currentAyah: 4 };
    const last = run([
      ...RECORDED,
      { type: "checked", decision: "accepted", findings: [], session: done, xp: 20 },
    ]);
    expect(sessionReducer(last, { type: "next" })).toMatchObject({ screen: "ended", xp: 20 });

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

describe("the word being said", () => {
  const words = [
    { startMs: 0, endMs: 520 },
    { startMs: 520, endMs: 1240 },
    { startMs: 1500, endMs: 2400 },
  ];

  it("is the word whose time holds the moment", () => {
    expect([0, 519, 520, 2399].map((ms) => wordAt(words, ms))).toEqual([0, 0, 1, 2]);
  });

  it("is none between words and after the last one", () => {
    expect(wordAt(words, 1300)).toBe(-1);
    expect(wordAt(words, 2400)).toBe(-1);
  });
});

describe("the words to practise", () => {
  const finding = (wordIndex: number) => ({ wordIndex }) as AiFinding;

  it("are the marked words in the ayah's order, each once, counted from 0", () => {
    expect(practisedWords([finding(4), finding(2), finding(4)])).toEqual([1, 3]);
  });

  it("leave out a finding about no word in particular", () => {
    expect(practisedWords([finding(0), finding(3)])).toEqual([2]);
  });

  it("are none without findings", () => {
    expect(practisedWords([])).toEqual([]);
  });
});

describe("lastTryNext", () => {
  const wrong = (ayah: number) => ({ ayah, decision: "error" as const, aiFailed: false });
  const unsure = (ayah: number, aiFailed = false) => ({
    ayah,
    decision: "uncertain" as const,
    aiFailed,
  });

  it("is true after the second wrong try of the ayah", () => {
    expect(lastTryNext({ ...SESSION, tries: [wrong(1), wrong(1)] }, 1)).toBe(true);
  });

  it("counts unclear tries with the wrong ones", () => {
    const session = { ...SESSION, tries: [wrong(1)], unclearTries: [{ ayah: 1 }, { ayah: 2 }] };
    expect(lastTryNext(session, 1)).toBe(true);
    expect(lastTryNext(session, 2)).toBe(false);
  });

  it("counts unsure tries with the wrong ones, but not those the AI failed on", () => {
    expect(lastTryNext({ ...SESSION, tries: [wrong(1), unsure(1)] }, 1)).toBe(true);
    expect(lastTryNext({ ...SESSION, tries: [wrong(1), unsure(1, true)] }, 1)).toBe(false);
  });

  it("is false after the first, and counts only this ayah's tries", () => {
    expect(lastTryNext({ ...SESSION, tries: [wrong(1)] }, 1)).toBe(false);
    expect(lastTryNext({ ...SESSION, tries: [wrong(2), wrong(2), wrong(1)] }, 1)).toBe(false);
  });
});
