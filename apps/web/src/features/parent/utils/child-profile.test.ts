import { describe, expect, it } from "vitest";
import { type ChildDetails } from "@/shared/api/children-api";
import {
  childAge,
  childChanges,
  confirmsName,
  EMPTY_CHILD_FORM,
  sortByAge,
  toChildForm,
  toNewChild,
  validateChildForm,
} from "./child-profile";

const TODAY = new Date("2026-11-14T10:00:00Z");

const child = (overrides: Partial<ChildDetails>): ChildDetails => ({
  id: "c1",
  name: "Layla",
  dateOfBirth: "2019-02-02",
  ageBand: "6-8",
  homeLanguage: "ar",
  interests: ["Space", "Animals"],
  learningGoals: [],
  pet: null,
  hasPin: false,
  status: "active",
  avatarId: null,
  ...overrides,
});

describe("sortByAge", () => {
  it("lists the youngest child first", () => {
    const older = child({ id: "y", name: "Yusuf", dateOfBirth: "2016-05-01" });
    const younger = child({ id: "l", name: "Layla", dateOfBirth: "2019-02-02" });
    expect(sortByAge([older, younger]).map((c) => c.id)).toEqual(["l", "y"]);
  });

  it("orders twins by name", () => {
    const b = child({ id: "b", name: "Badr" });
    const a = child({ id: "a", name: "Amal" });
    expect(sortByAge([b, a]).map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("childAge", () => {
  it("counts whole years", () => {
    expect(childAge("2019-02-02", TODAY)).toBe(7);
    expect(childAge("2019-12-01", TODAY)).toBe(6);
  });

  it("gives nothing for a date that does not exist", () => {
    expect(childAge("2019-02-30", TODAY)).toBeUndefined();
  });
});

describe("validateChildForm", () => {
  const valid = { ...EMPTY_CHILD_FORM, name: "Test Child", dateOfBirth: "2017-03-15" };

  it("accepts a name and a date of birth; the nickname and gender are optional", () => {
    expect(validateChildForm(valid, TODAY)).toEqual({});
    expect(validateChildForm({ ...valid, nickname: "Lulu", gender: "female" }, TODAY)).toEqual({});
  });

  it("needs a name of 50 characters or fewer", () => {
    expect(validateChildForm({ ...valid, name: "  " }, TODAY).name).toBe("required");
    expect(validateChildForm({ ...valid, name: "x".repeat(51) }, TODAY).name).toBe("tooLong");
  });

  it("keeps a nickname to 50 characters or fewer", () => {
    expect(validateChildForm({ ...valid, nickname: "x".repeat(51) }, TODAY).nickname).toBe(
      "tooLong",
    );
  });

  it("needs a real date of birth", () => {
    expect(validateChildForm({ ...valid, dateOfBirth: "" }, TODAY).dateOfBirth).toBe("required");
    expect(validateChildForm({ ...valid, dateOfBirth: "2017-02-30" }, TODAY).dateOfBirth).toBe(
      "required",
    );
  });

  it("needs a child aged 6 to 18: the last band is 12 and over (Osama, 17/12)", () => {
    expect(validateChildForm({ ...valid, dateOfBirth: "2020-11-15" }, TODAY).dateOfBirth).toBe(
      "ageRange",
    );
    expect(validateChildForm({ ...valid, dateOfBirth: "2007-11-14" }, TODAY).dateOfBirth).toBe(
      "ageRange",
    );
    expect(validateChildForm({ ...valid, dateOfBirth: "2011-11-14" }, TODAY)).toEqual({});
    expect(validateChildForm({ ...valid, dateOfBirth: "2007-11-15" }, TODAY)).toEqual({});
  });
});

describe("toNewChild", () => {
  it("sends the trimmed name, the date of birth, the nickname and the gender", () => {
    const form = {
      ...EMPTY_CHILD_FORM,
      name: " Huda ",
      nickname: "Hoodi",
      dateOfBirth: "2018-03-14",
      gender: "female" as const,
    };
    expect(toNewChild(form)).toEqual({
      name: "Huda",
      dateOfBirth: "2018-03-14",
      nickname: "Hoodi",
      gender: "female",
    });
  });

  it("leaves out an empty nickname and gender", () => {
    expect(toNewChild({ ...EMPTY_CHILD_FORM, name: "Huda", dateOfBirth: "2018-03-14" })).toEqual({
      name: "Huda",
      dateOfBirth: "2018-03-14",
    });
  });
});

describe("childChanges", () => {
  it("sends only what changed", () => {
    const saved = child({});
    const form = {
      ...toChildForm(saved),
      name: " Lulu ",
      nickname: "Lu",
      gender: "female" as const,
    };
    expect(childChanges(saved, form)).toEqual({ name: "Lulu", nickname: "Lu", gender: "female" });
  });

  it("keeps a saved nickname when the field is emptied, as the API cannot clear it", () => {
    const saved = child({ nickname: "Lu", gender: "female" });
    expect(childChanges(saved, { ...toChildForm(saved), nickname: " ", gender: "" })).toEqual({});
  });

  it("sends nothing when nothing changed", () => {
    const saved = child({});
    expect(childChanges(saved, toChildForm(saved))).toEqual({});
  });
});

describe("confirmsName", () => {
  it("takes the child's name in any case, with spaces around it", () => {
    expect(confirmsName(" LAYLA ", "Layla")).toBe(true);
    expect(confirmsName("ليلى", "ليلى")).toBe(true);
  });

  it("refuses another name, or none", () => {
    expect(confirmsName("Lay", "Layla")).toBe(false);
    expect(confirmsName("", "Layla")).toBe(false);
    expect(confirmsName(" ", " ")).toBe(false);
  });
});
