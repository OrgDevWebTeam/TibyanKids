import { describe, expect, it } from "vitest";
import { avatarChoices, avatarImage, avatarsFor, childPicture } from "./avatars";

const LABELS = { avatarGirl: "Girl avatar {n}", avatarBoy: "Boy avatar {n}" };

describe("avatarsFor", () => {
  it("offers only the avatars that match the child's gender, in the design's order", () => {
    expect(avatarsFor("female")).toEqual(["girl-34", "girl-38", "girl-17", "girl-40", "girl-33"]);
    expect(avatarsFor("male")).toEqual(["boy-11", "boy-12", "boy-18", "boy-20", "boy-19"]);
  });

  it("offers them all, girls then boys, while the gender is not known", () => {
    const all = avatarsFor();
    expect(all).toHaveLength(10);
    expect(all.slice(0, 5)).toEqual(avatarsFor("female"));
    expect(all.slice(5)).toEqual(avatarsFor("male"));
  });
});

describe("avatarChoices", () => {
  it("numbers each avatar among its own kind", () => {
    const labels = avatarChoices(avatarsFor(), LABELS).map((choice) => choice.label);
    expect(labels[1]).toBe("Girl avatar 2");
    expect(labels[5]).toBe("Boy avatar 1");
    expect(labels[9]).toBe("Boy avatar 5");
  });

  it("gives each one its drawing", () => {
    const [first] = avatarChoices(["boy-18"], LABELS);
    expect(first).toEqual({ id: "boy-18", image: avatarImage("boy-18"), label: "Boy avatar 1" });
    expect(first?.image).toMatch(/boy-18/);
  });
});

describe("childPicture", () => {
  it("shows the photo first, then the avatar, else nothing (the initial)", () => {
    expect(childPicture("blob:photo", "girl-17")).toBe("blob:photo");
    expect(childPicture(undefined, "girl-17")).toBe(avatarImage("girl-17"));
    expect(childPicture(undefined, null)).toBeUndefined();
  });
});
