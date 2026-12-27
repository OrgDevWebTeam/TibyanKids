import { describe, expect, it } from "vitest";
import { missionFormOf } from "./edit-mission";

// Edit task opens a published task in the Task form (synthetic data).

describe("missionFormOf", () => {
  it("fills the form with its competencies and its one day from before there could be several", () => {
    const form = missionFormOf({
      _id: "m1",
      type: "task",
      title: "Synthetic mission",
      ageBand: "12-14",
      domain: "character",
      pillars: ["character", "faith", "future_skills"],
      taskText: "Do a synthetic thing.",
      taskDate: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
      arabic: { title: "مهمة تجريبية", taskText: null },
    });
    expect(form).toEqual({
      title: "Synthetic mission",
      taskText: "Do a synthetic thing.",
      arabicTitle: "مهمة تجريبية",
      arabicTask: "",
      planet: "character",
      competencies: ["character", "faith"],
      ages: ["12-14"],
      // From before tasks had one: every level
      level: null,
      starter: false,
      dates: ["2026-12-01"],
      link: null,
    });
  });

  it("reads every age band and day, and what completes it", () => {
    const form = missionFormOf({
      _id: "m2",
      type: "task",
      title: "Synthetic mission",
      ageBand: "6-8",
      ageBands: ["6-8", "12-14"],
      taskDate: "2026-12-22",
      taskDates: ["2026-12-22", "2026-12-24"],
      link: { kind: "content", contentRoot: "s1" },
      domain: "future_skills",
      updatedAt: "2026-12-01T10:00:00.000Z",
    });
    expect(form.ages).toEqual(["6-8", "12-14"]);
    expect(form.dates).toEqual(["2026-12-22", "2026-12-24"]);
    expect(form.link).toEqual({ kind: "content", id: "s1", planet: "future_skills" });
    expect(form.competencies).toEqual([]);
  });

  it("asks for new days when an old daily task is edited", () => {
    const form = missionFormOf({
      _id: "m3",
      type: "task",
      title: "Synthetic mission",
      ageBand: "6-8",
      domain: "quran",
      daily: true,
      taskDate: "2026-11-26",
      updatedAt: "2026-12-01T10:00:00.000Z",
    });
    expect(form.dates).toEqual([]);
  });
});
