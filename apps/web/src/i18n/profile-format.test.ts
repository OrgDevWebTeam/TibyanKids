import { describe, expect, it } from "vitest";
import { countryName, experienceDates, monthText } from "./profile-format";

describe("profile names", () => {
  it("names a country in the interface language", () => {
    expect(countryName("en", "jo")).toBe("Jordan");
    expect(countryName("ar", "JO")).toBe("الأردن");
  });
});

describe("experience months", () => {
  it("reads a month in Western digits in both languages", () => {
    expect(monthText("en", "2020-09")).toBe("Sep 2020");
    expect(monthText("ar", "2020-09")).toMatch(/2020/);
  });

  it("ends a current experience with the word for now", () => {
    const item = { from: "2020-09", to: null, current: true };
    expect(experienceDates("en", item, "Present")).toBe("Sep 2020 – Present");
    expect(experienceDates("en", { ...item, to: "2022-06", current: false }, "Present")).toBe(
      "Sep 2020 – Jun 2022",
    );
  });
});
