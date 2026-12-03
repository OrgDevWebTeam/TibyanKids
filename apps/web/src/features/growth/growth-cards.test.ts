import { describe, expect, it } from "vitest";
import { growthChip } from "./growth-cards";

describe("growthChip", () => {
  it("never shows a domain without evidence as a low level", () => {
    expect(growthChip({ status: "not_assessed", level: null })).toBe("notAssessed");
    expect(growthChip(undefined)).toBe("notAssessed");
  });

  it("names the stage of a level from 0 to 5", () => {
    expect(growthChip({ status: "assessed", level: 0 })).toBe("emerging");
    expect(growthChip({ status: "assessed", level: 1 })).toBe("emerging");
    expect(growthChip({ status: "assessed", level: 2 })).toBe("growing");
    expect(growthChip({ status: "assessed", level: 3 })).toBe("growing");
    expect(growthChip({ status: "assessed", level: 5 })).toBe("strong");
  });
});
