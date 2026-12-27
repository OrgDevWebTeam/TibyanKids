import { describe, expect, it } from "vitest";
import {
  EMPTY_PLANET,
  type PlanetForm,
  newQuestion,
  planetBody,
  planetDraftProblems,
  planetProblems,
  questionDone,
  videoKindLabel,
  videoLength,
  videoProblem,
  withoutChoice,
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

describe("two to four choices", () => {
  const four = { ...wholeQuestion(1), answer: 3 };
  four.choices = [...four.choices, words("The sea", "البحر")];
  const swapped = (place: number, choice: { en: string; ar: string }) =>
    four.choices.map((kept, at) => (at === place ? choice : kept));

  it("sends a fourth choice", () => {
    expect(planetBody({ ...faith, questions: [four] }, "faith").material).toMatchObject({
      questions: [{ answer: "d", choices: [{}, {}, {}, { code: "d", label: { en: "The sea" } }] }],
    });
  });

  it("leaves out an empty choice, and keeps the right answer", () => {
    const gap = { ...four, choices: swapped(1, words("", " ")) };
    expect(questionDone(gap)).toBe(true);
    expect(planetBody({ ...faith, questions: [gap] }, "faith").material).toMatchObject({
      questions: [{ answer: "c", choices: [{ code: "a" }, { code: "b" }, { code: "c" }] }],
    });
  });

  it("needs two choices, and a right answer that is written", () => {
    const one = { ...four, choices: [words("Yes", "نعم"), words("", "")], answer: 0 };
    expect(questionDone(one)).toBe(false);
    expect(questionDone({ ...four, choices: swapped(3, words("", "")) })).toBe(false);
  });

  it("keeps the right answer when a choice is taken away", () => {
    expect(withoutChoice(four, 0)).toMatchObject({ answer: 2 });
    expect(withoutChoice({ ...four, answer: 1 }, 2)).toMatchObject({ answer: 1 });
    expect(withoutChoice(four, 3)).toMatchObject({ answer: 2 });
  });
});

describe("questions in the video, and the mission after it", () => {
  it("sends the video's questions first, by their second", () => {
    const questions = [
      wholeQuestion(1),
      { ...wholeQuestion(2), at: 40 },
      { ...wholeQuestion(3), at: 12.5 },
    ];
    const material = planetBody({ ...faith, questions }, "faith").material;
    expect(material?.questions.map(({ code, at }) => [code, at])).toEqual([
      ["q1", 12.5],
      ["q2", 40],
      ["q3", undefined],
    ]);
  });

  it("asks for a mission's words only when there is one", () => {
    const off = { ...EMPTY_PLANET.mission, title: words("Thank a friend", "") };
    expect(planetProblems({ ...faith, mission: off }, "faith")).toEqual([]);
    expect(planetBody({ ...faith, mission: off }, "faith").mission).toBeNull();
    const on = { ...faith, mission: { ...off, on: true } };
    expect(planetProblems(on, "faith")).toEqual([
      "missionArabicTitle",
      "missionDoes",
      "missionArabicDoes",
    ]);
    expect(planetBody(on, "faith").mission).toEqual({
      title: { en: "Thank a friend", ar: null },
      task: { en: null, ar: null },
    });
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
