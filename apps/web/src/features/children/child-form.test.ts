import { describe, expect, it } from "vitest";
import { ageOn, checkNewPin, dateOfBirthRange, parseDate } from "./child-form";

const TODAY = new Date("2026-11-14T10:00:00Z");

describe("parseDate", () => {
  it("reads a date input value and refuses a day that does not exist", () => {
    expect(parseDate("2017-03-15")?.toISOString()).toBe("2017-03-15T00:00:00.000Z");
    expect(parseDate("2017-02-30")).toBeUndefined();
    expect(parseDate("")).toBeUndefined();
  });
});

describe("ageOn", () => {
  it("counts whole years, like the API", () => {
    expect(ageOn(new Date("2020-11-14T00:00:00Z"), TODAY)).toBe(6);
    expect(ageOn(new Date("2020-11-15T00:00:00Z"), TODAY)).toBe(5);
  });
});

describe("dateOfBirthRange", () => {
  it("covers ages 6 to 18 on the given day (the screens say 12 and over)", () => {
    expect(dateOfBirthRange(TODAY)).toEqual({ min: "2007-11-15", max: "2020-11-14" });
  });
});

describe("checkNewPin", () => {
  it("accepts four digits that are not easy to guess", () => {
    expect(checkNewPin("4729")).toEqual({ pin: "4729" });
  });

  it("waits for four digits", () => {
    expect(checkNewPin("47")).toEqual({ pin: "47", problem: "incomplete" });
  });

  it("refuses repeats and runs, as the design says", () => {
    for (const pin of ["1111", "0000", "1234", "6789", "4321"]) {
      expect(checkNewPin(pin).problem, pin).toBe("tooEasy");
    }
    // A run that wraps from 9 to 0 is not one.
    expect(checkNewPin("7890").problem).toBeUndefined();
  });

  it("reads Arabic digits and drops anything else", () => {
    expect(checkNewPin("٤٧٢٩")).toEqual({ pin: "4729" });
    expect(checkNewPin("4 7-2a9")).toEqual({ pin: "4729" });
  });
});
