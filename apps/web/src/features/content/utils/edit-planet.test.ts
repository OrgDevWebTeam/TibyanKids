import { describe, expect, it } from "vitest";
import { EMPTY_PLANET } from "./add-planet";
import { planetFormOf } from "./edit-planet";

// Edit planet content opens a published lesson in the form (synthetic data).

const BASE = {
  _id: "p0",
  type: "lesson",
  status: "published",
  title: "Synthetic lesson",
  ageBand: "9-11",
  level: "intermediate",
  domain: "faith",
  updatedAt: "2026-12-02T10:00:00.000Z",
};

describe("planetFormOf", () => {
  it("fills the form, its questions and their right answers", () => {
    const form = planetFormOf({
      ...BASE,
      arabic: { title: "درس تجريبي" },
      faith: { source: "quran", reference: "Synthetic 1:1", learns: { en: "To thank.", ar: null } },
      material: {
        questions: [
          {
            prompt: { en: "Which one?", ar: "أيّها؟" },
            choices: ["a", "b", "c"].map((code) => ({ code, label: { en: code, ar: code } })),
            answer: "b",
            at: 12.5,
          },
        ],
      },
    });
    expect(form).toMatchObject({
      title: "Synthetic lesson",
      arabicTitle: "درس تجريبي",
      age: "9-11",
      level: "intermediate",
      source: "quran",
      reference: "Synthetic 1:1",
      learns: { en: "To thank.", ar: "" },
      keepChallenges: true,
    });
    expect(form.questions).toEqual([
      {
        key: 1,
        prompt: { en: "Which one?", ar: "أيّها؟" },
        choices: ["a", "b", "c"].map((code) => ({ en: code, ar: code })),
        answer: 1,
        at: 12.5,
      },
    ]);
    expect(form.mission.on).toBe(false);
  });

  it("keeps every choice of a question, and the lesson's mission", () => {
    const codes = ["a", "b", "c", "d"];
    const form = planetFormOf({
      ...BASE,
      mission: {
        title: { en: "Thank a friend", ar: "اشكر صديقًا" },
        task: { en: "Say it.", ar: null },
      },
      material: {
        questions: [
          {
            prompt: { en: "Which one?", ar: "أيّها؟" },
            choices: codes.map((code) => ({ code, label: { en: code, ar: code } })),
            answer: "d",
          },
        ],
      },
    });
    expect(form.questions[0]).toMatchObject({ answer: 3, at: null });
    expect(form.questions[0]?.choices).toHaveLength(4);
    expect(form.mission).toEqual({
      on: true,
      title: { en: "Thank a friend", ar: "اشكر صديقًا" },
      does: { en: "Say it.", ar: "" },
    });
  });

  it("leaves the challenges out of a lesson without questions", () => {
    const form = planetFormOf({ ...BASE, domain: "character", material: null, ageBand: "1-2" });
    expect(form.keepChallenges).toBe(false);
    expect(form.questions).toEqual(EMPTY_PLANET.questions);
    // A band the form does not know becomes the first one
    expect(form.age).toBe(EMPTY_PLANET.age);
    expect(form.place).toBeNull();
  });
});
