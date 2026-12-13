import { describe, expect, it } from "vitest";
import { readTheme, readThemeChoice, setThemeChoice } from "./theme";

// Node has no storage and no media query: the device's setting reads as light.
describe("theme choice", () => {
  it("follows the device until the parent chooses, and again after System", () => {
    expect(readThemeChoice()).toBe("system");
    setThemeChoice("dark");
    expect(readThemeChoice()).toBe("dark");
    expect(readTheme()).toBe("dark");
    setThemeChoice("system");
    expect(readThemeChoice()).toBe("system");
    expect(readTheme()).toBe("light");
  });
});
