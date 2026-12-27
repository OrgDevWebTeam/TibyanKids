import { describe, expect, it } from "vitest";
import { nationalityName } from "./nationality";
import {
  ageRange,
  countryName,
  experienceDates,
  monthText,
  placeText,
  titledName,
} from "./profile-format";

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

describe("the teacher's profile in words", () => {
  it("joins age bands that follow each other", () => {
    expect(ageRange([])).toBe("");
    expect(ageRange(["9-11", "6-8"])).toBe("6–11");
    expect(ageRange(["6-8", "9-11", "12-14"])).toBe("6–14");
    expect(ageRange(["6-8", "12-14"])).toBe("6–8, 12–14");
  });

  it("writes the place with what is known", () => {
    expect(placeText("en", "Amman", "JO")).toBe("Amman, Jordan");
    expect(placeText("en", "", "JO")).toBe("Jordan");
    expect(placeText("en", "", null)).toBe("");
  });

  it("puts the title before the name once", () => {
    const forms = { ustadh: "Ustadh {name}", ustadha: "Ustadha {name}" };
    expect(titledName(forms, "ustadha", "Mariam")).toBe("Ustadha Mariam");
    expect(titledName(forms, "ustadha", "Ustadha Mariam")).toBe("Ustadha Mariam");
    expect(titledName(forms, null, "Mariam")).toBe("Mariam");
  });

  it("says the Arabic nationality in the teacher's form", () => {
    expect(nationalityName("ar", "JO")).toBe("أردني/ة");
    expect(nationalityName("ar", "JO", "ustadha")).toBe("أردنية");
    expect(nationalityName("ar", "JO", "ustadh")).toBe("أردني");
    expect(nationalityName("en", "JO", "ustadha")).toBe("Jordanian");
  });
});
