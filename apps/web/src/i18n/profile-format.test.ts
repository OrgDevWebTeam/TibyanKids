import { describe, expect, it } from "vitest";
import { countryName, experienceDates, languageName, monthText, placeText } from "./profile-format";

describe("profile names", () => {
  it("names a country and a language in the interface language", () => {
    expect(countryName("en", "jo")).toBe("Jordan");
    expect(languageName("en", "AR")).toBe("Arabic");
    expect(languageName("ar", "en")).toBe("الإنجليزية");
  });

  it("joins the city and the country that are given", () => {
    expect(placeText("en", " Amman ", "JO")).toBe("Amman, Jordan");
    expect(placeText("en", "", "JO")).toBe("Jordan");
    expect(placeText("en", "Amman", null)).toBe("Amman");
    expect(placeText("en", "", null)).toBe("");
  });
});

describe("experience months", () => {
  it("reads a month in Western digits in both languages", () => {
    expect(monthText("en", "2020-09")).toBe("Sep 2020");
    expect(monthText("ar", "2020-09")).toMatch(/2020/);
  });

  it("ends a current experience with the word for now", () => {
    const item = { title: "T", place: "P", from: "2020-09", to: null, current: true };
    expect(experienceDates("en", item, "Present")).toBe("Sep 2020 – Present");
    expect(experienceDates("en", { ...item, to: "2022-06", current: false }, "Present")).toBe(
      "Sep 2020 – Jun 2022",
    );
  });
});
