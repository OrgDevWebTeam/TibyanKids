import { describe, expect, it } from "vitest";
import { pinOf, pinPairProblem } from "./new-pin-fields";

describe("a new child PIN, typed twice", () => {
  it("needs 4 digits, the same twice", () => {
    expect(pinPairProblem({ pin: "", again: "" })).toBe("short");
    expect(pinPairProblem({ pin: "12a", again: "12a" })).toBe("short");
    expect(pinPairProblem({ pin: "1234", again: "1243" })).toBe("mismatch");
    expect(pinPairProblem({ pin: "1234", again: "" })).toBe("mismatch");
    expect(pinPairProblem({ pin: "0427", again: "0427" })).toBeNull();
  });

  it("reads Arabic digits as the same PIN", () => {
    expect(pinPairProblem({ pin: "١٢٣٤", again: "1234" })).toBeNull();
    expect(pinOf({ pin: "١٢٣٤", again: "1234" })).toBe("1234");
  });
});
