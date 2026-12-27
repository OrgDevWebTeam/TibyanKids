import { describe, expect, it } from "vitest";
import { nationalityName } from "./nationality";

describe("nationalityName", () => {
  it("names the nationality in both languages", () => {
    expect(nationalityName("en", "JO")).toBe("Jordanian");
    expect(nationalityName("ar", "EG")).toBe("مصري/ة");
  });

  it("falls back to the country's name", () => {
    expect(nationalityName("en", "NZ")).toBe("New Zealand");
  });
});
