import { describe, expect, it } from "vitest";
import LINES from "./pet-lines.json";
import { bubbleParts, lineText, linesFor, voiceVersion, welcomeLines } from "./pet-voice";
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
  "not-sure",
  "moved-on",
  "ended",
];

describe("the pet's lines", () => {
  it("has every line the screens say, in English and in Arabic for a boy and a girl", () => {
    const keys = new Set(LINES.lines.map((line) => line.key));
    const said = SCREENS.flatMap((screen) => [
      ...linesFor(screen, false),
      ...linesFor(screen, true),
      ...linesFor(screen, false, true),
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
    expect(linesFor("recording", false)).toEqual([]);
  });

  it("asks for a tap on Listen only when the recitation could not play by itself", () => {
    expect(linesFor("listen-first", false)).toEqual(["listen-auto"]);
    expect(linesFor("listen-first", false, true)).toEqual(["listen-first"]);
  });

  it("tells a failed sending apart from the child's turn", () => {
    expect(linesFor("ayah", false)).toEqual(["your-turn"]);
    expect(linesFor("ayah", true)).toEqual(["send-failed"]);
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
    expect(lineText("ar-m", "incorrect-before")).toBe("اقتربت! استمع إلى الكلمة الصفراء.");
    expect(lineText("ar-f", "incorrect-before")).toBe("اقتربت! استمعي إلى الكلمة الصفراء.");
    expect(lineText("en", "incorrect-before")).toBe("Almost there! Listen to the yellow word.");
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
    expect(bubbleParts("Almost there! Listen to the yellow word.")).toEqual({
      title: "Almost there!",
      body: "Listen to the yellow word.",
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
