import { describe, expect, it } from "vitest";
import { type Experience } from "@/lib/api/teacher-profile";
import {
  byRecent,
  checkDetails,
  checkExperience,
  checkQualification,
  emptyExperience,
  emptyQualification,
  experienceDraft,
  hasChanges,
  postLength,
  putItem,
  qualificationDraft,
  removeItem,
  toExperience,
  toQualification,
  toYears,
  toggleSubject,
  yearsText,
} from "./profile-edit";

const TODAY = new Date(Date.UTC(2026, 11, 12));

const post = (from: string, to: string | null): Experience => ({
  title: "Teacher",
  organization: "Test centre",
  location: "",
  from,
  to,
  current: to === null,
  taught: "",
});

describe("checkExperience", () => {
  it("asks for the title, the organisation and the months, not the place or what was taught", () => {
    expect(checkExperience(emptyExperience())).toEqual({
      title: "required",
      organization: "required",
      from: "required",
      to: "required",
    });
  });

  it("needs no end month for a current post", () => {
    const draft = {
      ...emptyExperience(),
      title: " A ",
      organization: "B",
      location: " C ",
      from: "2020-09",
      current: true,
      taught: " D ",
    };
    expect(checkExperience(draft)).toEqual({});
    expect(toExperience(draft)).toEqual({
      title: "A",
      organization: "B",
      location: "C",
      from: "2020-09",
      to: null,
      current: true,
      taught: "D",
    });
  });

  it("refuses an end before the start and texts over their limits", () => {
    const draft = {
      ...emptyExperience(),
      title: "x".repeat(101),
      organization: "B",
      location: "x".repeat(101),
      from: "2020-09",
      to: "2020-08",
      taught: "x".repeat(201),
    };
    expect(checkExperience(draft)).toEqual({
      title: "tooLong",
      location: "tooLong",
      taught: "tooLongTaught",
      to: "endBeforeStart",
    });
    expect(
      checkExperience({
        ...draft,
        title: "A",
        location: "",
        taught: "x".repeat(200),
        to: "2020-09",
      }),
    ).toEqual({});
  });

  it("opens a saved post as it was", () => {
    const item = post("2018-09", "2023-12");
    expect(toExperience(experienceDraft(item))).toEqual(item);
  });
});

describe("checkQualification", () => {
  it("asks for the texts, the year and a subject", () => {
    expect(checkQualification({ ...emptyQualification(), name: " " }, TODAY)).toEqual({
      name: "required",
      institution: "required",
      year: "required",
      subjects: "chooseSubject",
    });
  });

  it("takes a whole year from 1950 to this year", () => {
    const draft = { name: "A", institution: "B", year: "2027", subjects: ["quran" as const] };
    expect(checkQualification(draft, TODAY)).toEqual({ year: "year" });
    expect(checkQualification({ ...draft, year: "1949" }, TODAY)).toEqual({ year: "year" });
    expect(checkQualification({ ...draft, year: "2019.5" }, TODAY)).toEqual({ year: "year" });
    expect(checkQualification({ ...draft, year: "2026" }, TODAY)).toEqual({});
  });

  it("saves the year as a number and the subjects in the design's order", () => {
    const draft = {
      name: " A ",
      institution: "B",
      year: " 2019 ",
      subjects: ["quran" as const, "arabic" as const],
    };
    expect(toQualification(draft)).toEqual({
      name: "A",
      institution: "B",
      year: 2019,
      subjects: ["arabic", "quran"],
    });
    expect(qualificationDraft(toQualification(draft))).toEqual({
      name: "A",
      institution: "B",
      year: "2019",
      subjects: ["arabic", "quran"],
    });
  });
});

describe("checkDetails", () => {
  it("asks for the name and takes whole years from 0 to 60, or none", () => {
    expect(checkDetails(" ", "")).toEqual({ name: "required" });
    expect(checkDetails("x".repeat(81), "")).toEqual({ name: "tooLong" });
    expect(checkDetails("A", "61")).toEqual({ yearsOfExperience: "wholeYears" });
    expect(checkDetails("A", "2.5")).toEqual({ yearsOfExperience: "wholeYears" });
    expect(checkDetails("A", "0")).toEqual({});
    expect(toYears(" ")).toBeNull();
    expect(toYears("8")).toBe(8);
    expect(yearsText(null)).toBe("");
    expect(yearsText(0)).toBe("0");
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

  it("turns a subject on and off in the design's order", () => {
    expect(toggleSubject(["quran"], "quran")).toEqual([]);
    expect(toggleSubject(["quran"], "arabic")).toEqual(["arabic", "quran"]);
  });

  it("sees a change", () => {
    const fields = {
      name: "Test teacher",
      nationality: "JO",
      yearsOfExperience: 8,
      subjects: [],
      experiences: [],
      qualifications: [],
    };
    expect(hasChanges(fields, { ...fields })).toBe(false);
    expect(hasChanges(fields, { ...fields, yearsOfExperience: 9 })).toBe(true);
  });
});

describe("postLength", () => {
  it("counts the first and the last month", () => {
    expect(postLength(post("2018-09", "2023-12"), new Date())).toEqual({ years: 5, months: 4 });
    expect(postLength(post("2024-01", null), TODAY)).toEqual({ years: 3, months: 0 });
  });
});
