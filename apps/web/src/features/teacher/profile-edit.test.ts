import { describe, expect, it } from "vitest";
import { type Experience } from "@/lib/api/teacher-profile";
import {
  byRecent,
  checkExperience,
  checkQualification,
  emptyExperience,
  hasChanges,
  postLength,
  putItem,
  removeItem,
  toExperience,
  toggleSubject,
} from "./profile-edit";

const post = (from: string, to: string | null): Experience => ({
  title: "Teacher",
  place: "Test centre",
  from,
  to,
  current: to === null,
});

describe("checkExperience", () => {
  it("asks for the title, the place and the months", () => {
    expect(checkExperience(emptyExperience())).toEqual({
      title: "required",
      place: "required",
      from: "required",
      to: "required",
    });
  });

  it("needs no end month for a current post", () => {
    const draft = {
      ...emptyExperience(),
      title: " A ",
      place: "B",
      from: "2020-09",
      current: true,
    };
    expect(checkExperience(draft)).toEqual({});
    expect(toExperience(draft)).toEqual({
      title: "A",
      place: "B",
      from: "2020-09",
      to: null,
      current: true,
    });
  });

  it("refuses an end before the start and a title over 100 letters", () => {
    const draft = {
      title: "x".repeat(101),
      place: "B",
      from: "2020-09",
      to: "2020-08",
      current: false,
    };
    expect(checkExperience(draft)).toEqual({ title: "tooLong", to: "endBeforeStart" });
    expect(checkExperience({ ...draft, title: "A", to: "2020-09" })).toEqual({});
  });
});

describe("checkQualification", () => {
  it("asks for both texts", () => {
    expect(checkQualification({ name: " ", institution: "Test institute" })).toEqual({
      name: "required",
    });
  });
});

describe("lists", () => {
  it("puts the most recent post first", () => {
    const list = [post("2016-09", "2018-06"), post("2024-01", null), post("2018-09", "2023-12")];
    expect(byRecent(list).map((item) => item.from)).toEqual(["2024-01", "2018-09", "2016-09"]);
  });

  it("adds, replaces and removes an item", () => {
    expect(putItem(["a", "b"], null, "c")).toEqual(["a", "b", "c"]);
    expect(putItem(["a", "b"], 1, "c")).toEqual(["a", "c"]);
    expect(removeItem(["a", "b"], 0)).toEqual(["b"]);
  });

  it("keeps a subject's saved description when it is chosen again", () => {
    const saved = [{ subject: "quran" as const, description: "Saved" }];
    const off = toggleSubject(saved, "quran", saved);
    expect(off).toEqual([]);
    expect(toggleSubject(off, "arabic", saved)).toEqual([{ subject: "arabic", description: "" }]);
    expect(toggleSubject([{ subject: "arabic", description: "" }], "quran", saved)).toEqual([
      { subject: "arabic", description: "" },
      { subject: "quran", description: "Saved" },
    ]);
  });

  it("sees a change", () => {
    const fields = {
      city: "",
      country: null,
      nationality: "JO",
      languages: [],
      subjects: [],
      bio: "",
      experiences: [],
      qualifications: [],
    };
    expect(hasChanges(fields, { ...fields })).toBe(false);
    expect(hasChanges(fields, { ...fields, nationality: "SA" })).toBe(true);
  });
});

describe("postLength", () => {
  it("counts the first and the last month", () => {
    expect(postLength(post("2018-09", "2023-12"), new Date())).toEqual({ years: 5, months: 4 });
    expect(postLength(post("2024-01", null), new Date(Date.UTC(2026, 11, 12)))).toEqual({
      years: 3,
      months: 0,
    });
  });
});
