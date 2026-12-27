import { describe, expect, it } from "vitest";
import LINES from "./pet-lines.json";
import { bubbleParts, clipName, lineText, linesFor, voiceVersion, welcomeLines } from "./pet-voice";
import { type SessionScreen } from "./session-state";

const SCREENS: SessionScreen[] = [
  "notice",
  "listen-first",
  "ayah",
  "recording",
  "mic-off",
  "checking",
  "correct",
  "incorrect",
  "record-again",
  "read-again",
  "not-sure",
  "moved-on",
  "ended",
];

describe("the pet's lines", () => {
  it("has every line the screens say, in English and in Arabic for a boy and a girl", () => {
    const keys = new Set(LINES.lines.map((line) => line.key));
    const said = SCREENS.flatMap((screen) => [
      ...linesFor(screen, { failed: false }),
      ...linesFor(screen, { failed: true }),
      ...linesFor(screen, { failed: false, tapToListen: true }),
      // The longest ayah of the prototype has 9 words; there are lines for 10.
      ...linesFor(screen, {
        failed: false,
        words: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        lastTry: true,
        qalqala: true,
      }),
      ...linesFor(screen, { failed: false, endedAs: "error" }),
      ...linesFor(screen, { failed: false, endedAs: "uncertain" }),
      ...linesFor(screen, { failed: false, noTeacher: true }),
      ...linesFor(screen, { failed: false, noTeacher: true, endedAs: "error" }),
      ...linesFor(screen, { failed: false, noTeacher: true, endedAs: "uncertain" }),
    ]);
    const shown = [
      "listening",
      "recording",
      "one-minute",
      ...welcomeLines(1, true),
      ...welcomeLines(114, true),
    ];
    for (const key of [...said, ...shown]) expect(keys).toContain(key);
    for (const line of LINES.lines) {
      expect([line.en, line.ar_m, line.ar_f].every((text) => text.length > 0)).toBe(true);
    }
  });

  it("says nothing while the child records", () => {
    expect(linesFor("recording", { failed: false })).toEqual([]);
  });

  it("asks for a tap on Listen only when the recitation could not play by itself", () => {
    expect(linesFor("listen-first", { failed: false })).toEqual(["listen-auto"]);
    expect(linesFor("listen-first", { failed: false, tapToListen: true })).toEqual([
      "listen-first",
    ]);
  });

  it("names each word to practise, then asks for another try", () => {
    expect(linesFor("incorrect", { failed: false, words: [1, 3] })).toEqual([
      "almost-there",
      "word-2",
      "word-4",
      "incorrect-after",
    ]);
  });

  it("says after an unclear recording, before the last try, that it is the last", () => {
    expect(linesFor("record-again", { failed: false })).toEqual(["record-again"]);
    expect(linesFor("record-again", { failed: false, lastTry: true })).toEqual([
      "record-again",
      "one-more-try",
    ]);
  });

  it("says how the ayah ended when the child moves on: wrong, unsure or not heard", () => {
    expect(linesFor("moved-on", { failed: false, endedAs: "error" })).toEqual(["moved-on-wrong"]);
    expect(linesFor("moved-on", { failed: false, endedAs: "uncertain" })).toEqual([
      "moved-on-unsure",
    ]);
    expect(linesFor("moved-on", { failed: false, endedAs: "unclear" })).toEqual(["moved-on"]);
  });

  it("promises no teacher on a plan without teacher review", () => {
    const context = { failed: false, noTeacher: true };
    const said = [
      ...linesFor("not-sure", context),
      ...linesFor("moved-on", { ...context, endedAs: "error" }),
      ...linesFor("moved-on", { ...context, endedAs: "uncertain" }),
      ...linesFor("moved-on", { ...context, endedAs: "unclear" }),
    ];
    expect(said).toEqual([
      "no-teacher-not-sure",
      "no-teacher-moved-on-wrong",
      "no-teacher-moved-on-unsure",
      "no-teacher-moved-on",
    ]);
    for (const key of said) {
      expect(lineText("en", key)).not.toMatch(/teacher/i);
      expect(lineText("ar-m", key)).not.toContain("معلم");
      expect(lineText("ar-f", key)).not.toContain("معلم");
    }
    expect(linesFor("correct", context)).toEqual(["correct"]);
  });

  it("asks for the ayah once more when the checker is not sure, and says when it is the last try", () => {
    expect(linesFor("read-again", { failed: false })).toEqual(["read-again"]);
    expect(linesFor("read-again", { failed: false, lastTry: true })).toEqual([
      "read-again",
      "one-more-try",
    ]);
  });

  it("praises a correct recitation, with nothing to look at", () => {
    expect(linesFor("correct", { failed: false, haraka: true })).toEqual(["correct"]);
  });

  it("names each coloured word when the checker suspects some", () => {
    expect(linesFor("read-again", { failed: false, words: [2], lastTry: true })).toEqual([
      "read-again-word",
      "word-3",
      "read-again",
      "one-more-try",
    ]);
    expect(linesFor("read-again", { failed: false, words: [0, 3] })).toEqual([
      "read-again-words",
      "word-1",
      "word-4",
      "read-again",
    ]);
  });

  it("adds the haraka reminder after the words when a haraka was not read right", () => {
    expect(linesFor("incorrect", { failed: false, words: [1], haraka: true })).toEqual([
      "almost-there",
      "word-2",
      "haraka-reminder",
      "incorrect-after",
    ]);
  });

  it("adds the qalqala reminder after the words, before trying again", () => {
    expect(linesFor("incorrect", { failed: false, words: [2], qalqala: true })).toEqual([
      "almost-there",
      "word-3",
      "qalqala-reminder",
      "incorrect-after",
    ]);
  });

  it("adds the ghunna reminder after the words, before trying again", () => {
    expect(linesFor("incorrect", { failed: false, words: [1], ghunna: true })).toEqual([
      "almost-there",
      "word-2",
      "ghunna-reminder",
      "incorrect-after",
    ]);
  });

  it("adds the madd hint to a correct ayah", () => {
    expect(linesFor("correct", { failed: false, madd: true })).toEqual(["correct", "madd-hint"]);
    expect(linesFor("correct", { failed: false })).toEqual(["correct"]);
  });

  it("says before the last try that it is the last", () => {
    expect(linesFor("incorrect", { failed: false, words: [0], lastTry: true })).toEqual([
      "almost-there",
      "word-1",
      "one-more-try",
      "incorrect-after",
    ]);
  });

  it("tells a failed sending apart from the child's turn", () => {
    expect(linesFor("ayah", { failed: false })).toEqual(["your-turn"]);
    expect(linesFor("ayah", { failed: true })).toEqual(["send-failed"]);
  });
});

describe("clipName", () => {
  it("gives each version its own clip, and an Arabic word or sentence one clip for everyone", () => {
    expect(clipName("ar-f", "arabic-read-word")).toBe("ar-f-arabic-read-word");
    expect(clipName("en", "word-W-BAYT")).toBe("word-W-BAYT");
    expect(clipName("ar-m", "sentence-S-BAYT")).toBe("sentence-S-BAYT");
  });

  it("keeps each version's clip for the Quran planet's word to practise", () => {
    expect(clipName("en", "word-2")).toBe("en-word-2");
    expect(clipName("ar-f", "word-10")).toBe("ar-f-word-10");
  });
});

describe("voiceVersion", () => {
  it("is English, or Arabic for a girl, or for a boy (also when the gender is not known)", () => {
    expect(voiceVersion("en", "female")).toBe("en");
    expect(voiceVersion("ar", "female")).toBe("ar-f");
    expect(voiceVersion("ar", "male")).toBe("ar-m");
    expect(voiceVersion("ar", undefined)).toBe("ar-m");
  });
});

describe("lineText", () => {
  it("shows the Arabic without the vowel marks, to a boy or to a girl", () => {
    expect(lineText("ar-m", "incorrect-after")).toBe("الآن اضغط على الميكروفون، وحاول مرة أخرى.");
    expect(lineText("ar-f", "incorrect-after")).toBe("الآن اضغطي على الميكروفون، وحاولي مرة أخرى.");
    expect(lineText("en", "word-2")).toBe("The second word needs practice.");
    expect(lineText("ar-m", "word-2")).toBe("الكلمة الثانية تحتاج إلى تدريب.");
  });

  it("is empty for a line that does not exist", () => {
    expect(lineText("en", "nothing")).toBe("");
  });

  it("puts the child's name in the welcome", () => {
    expect(lineText("en", "welcome-name", "Layla")).toBe("Welcome, Layla!");
    expect(lineText("ar-f", "welcome-name", "ليلى")).toBe("أهلا يا ليلى!");
  });
});

describe("bubbleParts", () => {
  it("puts the first sentence in the title and the rest in the body", () => {
    expect(bubbleParts("Almost there! The second word needs practice.")).toEqual({
      title: "Almost there!",
      body: "The second word needs practice.",
    });
    expect(bubbleParts("Listen carefully…")).toEqual({ title: "Listen carefully…" });
  });
});

describe("welcomeLines", () => {
  it("starts with the child's name only when their clip came", () => {
    expect(welcomeLines(112, true)).toEqual(["welcome-name", "welcome-112"]);
    expect(welcomeLines(112, false)).toEqual(["welcome-112"]);
  });
});
