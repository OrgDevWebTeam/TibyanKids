import { describe, expect, it } from "vitest";
import {
  EMPTY_PLANET,
  type PlanetForm,
  newQuestion,
  planetBody,
  planetDraftProblems,
  planetProblems,
  videoKindLabel,
  videoLength,
  videoProblem,
} from "./add-planet";

const words = (en: string, ar: string) => ({ en, ar });

function wholeQuestion(key: number) {
  return {
    ...newQuestion(key),
    prompt: words("Who made the sky?", "من خلق السماء؟"),
    choices: [words("Allah", "الله"), words("People", "الناس"), words("Birds", "الطيور")],
    answer: 0,
  };
}

const faith: PlanetForm = {
  ...EMPTY_PLANET,
  title: "Allah made the sky",
  arabicTitle: "الله خلق السماء",
  source: "quran",
  reference: "Surah Al-Mulk 67:3",
  learns: words("Allah made everything.", "الله خلق كل شيء."),
  questions: [wholeQuestion(1)],
};

describe("planetProblems", () => {
  it("lists everything an empty Faith lesson needs, in the form's order", () => {
    expect(planetProblems(EMPTY_PLANET, "faith")).toEqual([
      "title",
      "arabicTitle",
      "source",
      "reference",
      "learns",
      "learnsAr",
      "questions",
    ]);
  });

  it("asks a Manners lesson for its own card, not the Faith one", () => {
    expect(planetProblems({ ...EMPTY_PLANET, keepChallenges: false }, "character")).toEqual([
      "title",
      "arabicTitle",
      "place",
      "situation",
      "situationAr",
      "goodManner",
      "goodMannerAr",
    ]);
  });

  it("is happy with a whole lesson, and waits for a video still being made ready", () => {
    expect(planetProblems(faith, "faith")).toEqual([]);
    expect(planetProblems(faith, "faith", true)).toEqual(["video"]);
  });

  it("needs every question whole while the challenges are kept", () => {
    const half = { ...faith, questions: [wholeQuestion(1), newQuestion(2)] };
    expect(planetProblems(half, "faith")).toEqual(["questions"]);
    expect(planetProblems({ ...half, keepChallenges: false }, "faith")).toEqual([]);
  });

  it("keeps a draft with only its English title", () => {
    expect(planetDraftProblems(EMPTY_PLANET)).toEqual(["title"]);
    expect(planetDraftProblems({ ...EMPTY_PLANET, title: "Kindness" })).toEqual([]);
  });
});

describe("planetBody", () => {
  it("sends a Faith lesson with its card and its questions", () => {
    const body = planetBody(faith, "faith");
    expect(body).toMatchObject({
      type: "lesson",
      domain: "faith",
      pillars: ["faith"],
      level: "beginner",
      arabic: { title: "الله خلق السماء" },
      faith: { source: "quran", reference: "Surah Al-Mulk 67:3" },
      material: {
        format: "faith",
        title: { en: "Allah made the sky", ar: "الله خلق السماء" },
        questions: [
          {
            code: "q1",
            answer: "a",
            choices: [{ code: "a" }, { code: "b" }, { code: "c" }],
          },
        ],
      },
    });
    expect(body).not.toHaveProperty("manners");
  });

  it("removes the questions when the challenges are left out", () => {
    expect(planetBody({ ...faith, keepChallenges: false }, "faith").material).toBeNull();
  });

  it("leaves half-written questions out of a draft", () => {
    const draft = { ...faith, questions: [newQuestion(1)] };
    expect(planetBody(draft, "faith")).not.toHaveProperty("material");
  });

  it("sends a Manners lesson with its place and blanks as null", () => {
    const body = planetBody({ ...EMPTY_PLANET, title: "Sharing", place: "school" }, "character");
    expect(body).toMatchObject({
      domain: "character",
      manners: { place: "school", situation: { en: null, ar: null } },
    });
    expect(body).not.toHaveProperty("faith");
  });
});

describe("the video", () => {
  it("refuses other files and videos over 200 MB before sending them", () => {
    expect(videoProblem({ name: "lesson.MKV", size: 1 })).toBeNull();
    expect(videoProblem({ name: "notes.pdf", size: 1 })).toBe("wrongKind");
    expect(videoProblem({ name: "lesson.mp4", size: 201 * 1024 * 1024 })).toBe("tooBig");
  });

  it("names its kind and its length as the design does", () => {
    expect(videoKindLabel("video/mp4", "lesson.avi")).toBe("MP4");
    expect(videoKindLabel("video/quicktime", "lesson.mov")).toBe("MOV");
    expect(videoLength(90)).toBe("1:30");
    expect(videoLength(null)).toBeNull();
  });
});
