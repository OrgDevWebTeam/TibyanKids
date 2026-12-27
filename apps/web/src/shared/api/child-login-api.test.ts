import { describe, expect, it } from "vitest";
import { childLoginLink, clockOf, codeFromHash, secondsLeft } from "./child-login-api";

const CODE = "vHHJP3F8-5pvS-ozy_yirkJbGoK7XWWY6dQ5lGnNpTM";

describe("the sign-in QR", () => {
  it("holds the child-login page with the code after the #", () => {
    expect(childLoginLink("https://app.example", "ar", CODE)).toBe(
      `https://app.example/ar/child-login#${CODE}`,
    );
  });

  it("reads the code back from the address", () => {
    expect(codeFromHash(`#${CODE}`)).toBe(CODE);
  });

  it("refuses an address without a real code", () => {
    expect(codeFromHash("")).toBeNull();
    expect(codeFromHash("#")).toBeNull();
    expect(codeFromHash("#abc")).toBeNull();
    expect(codeFromHash("#<script>alert(1)</script>")).toBeNull();
  });

  it("counts down in whole seconds and stops at zero", () => {
    const now = Date.parse("2026-12-13T10:00:00.000Z");
    expect(secondsLeft("2026-12-13T11:00:00.000Z", now)).toBe(3600);
    expect(secondsLeft("2026-12-13T10:00:00.400Z", now)).toBe(1);
    expect(secondsLeft("2026-12-13T09:59:00.000Z", now)).toBe(0);
  });

  it("shows the time left as the design's 01:00:00", () => {
    expect(clockOf(3600)).toBe("01:00:00");
    expect(clockOf(12)).toBe("00:00:12");
    expect(clockOf(3599)).toBe("00:59:59");
  });
});
