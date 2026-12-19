import { describe, expect, it } from "vitest";
import { EMPTY_MISSION } from "./add-content";
import { missionFormOf } from "./edit-mission";

// Edit mission opens a published mission in the Task form (synthetic data).

describe("missionFormOf", () => {
  it("fills the form with the planet, its competencies and its day", () => {
    const form = missionFormOf({
      _id: "m1",
      type: "task",
      title: "Synthetic mission",
      ageBand: "12-14",
      domain: "character",
      pillars: ["character", "faith", "future_skills"],
      taskText: "Do a synthetic thing.",
      daily: false,
      taskDate: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
      arabic: { title: "مهمة تجريبية", taskText: null },
    });
    expect(form).toEqual({
      title: "Synthetic mission",
      taskText: "Do a synthetic thing.",
      arabicTitle: "مهمة تجريبية",
      arabicTask: "",
      competencies: ["character", "faith"],
      age: "12-14",
      planet: "character",
      daily: false,
      date: "2026-12-01",
    });
  });

  it("leaves the planet empty when it is not one the form offers", () => {
    const form = missionFormOf({
      _id: "m2",
      type: "task",
      title: "Synthetic mission",
      ageBand: "6-8",
      domain: "future_skills",
      updatedAt: "2026-12-01T10:00:00.000Z",
    });
    expect(form.planet).toBeNull();
    expect(form.competencies).toEqual([]);
    expect(form.daily).toBe(false);
    expect(form.date).toBe(EMPTY_MISSION.date);
  });
});
