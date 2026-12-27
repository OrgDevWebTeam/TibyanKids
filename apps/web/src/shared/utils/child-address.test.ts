import { describe, expect, it } from "vitest";
import { childPage, onlyChildChanged } from "./child-address";

const at = (path: string) => new URL(path, "https://tibyan.test");

describe("childPage", () => {
  it("puts the child's id in the address of the page", () => {
    expect(childPage("en", "weekly", "c1")).toBe("/en/dashboard/weekly?child=c1");
  });

  it("opens the dashboard's home for an empty page", () => {
    expect(childPage("ar", "", "c1")).toBe("/ar/dashboard?child=c1");
  });
});

describe("onlyChildChanged", () => {
  it("is true when another child is chosen on the same page", () => {
    expect(onlyChildChanged(at("/en/dashboard?child=a"), at("/en/dashboard?child=b"))).toBe(true);
  });

  it("is true when a page without the child gets it, or loses it", () => {
    expect(onlyChildChanged(at("/en/dashboard/growth"), at("/en/dashboard/growth?child=a"))).toBe(
      true,
    );
    expect(onlyChildChanged(at("/en/dashboard?child=a"), at("/en/dashboard/weekly"))).toBe(true);
  });

  it("is false for the same address, so a reload of the data still runs", () => {
    expect(onlyChildChanged(at("/en/dashboard?child=a"), at("/en/dashboard?child=a"))).toBe(false);
  });

  it("is false when something else in the search changes", () => {
    expect(onlyChildChanged(at("/en/dashboard?child=a"), at("/en/dashboard?child=a&x=1"))).toBe(
      false,
    );
  });
});
