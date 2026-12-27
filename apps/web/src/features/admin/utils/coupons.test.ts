import { describe, expect, it } from "vitest";
import { emptyCoupon, newCode, readCoupon, type CouponList } from "./coupons";

const limits: CouponList["limits"] = {
  code: [3, 20],
  percent: [1, 100],
  duration: [1, 100],
  families: [1, 1_000_000],
};

describe("a coupon", () => {
  it("gets a new code each time, that the API takes", () => {
    const codes = Array.from({ length: 50 }, newCode);
    expect(new Set(codes).size).toBe(50);
    for (const code of codes) expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(readCoupon({ ...emptyCoupon(), plans: [], holders: [] }, limits).wrong).toEqual({});
  });

  it("is sent as the form says", () => {
    const draft = {
      ...emptyCoupon(),
      code: " free-1 ",
      percent: "100",
      count: "2",
      plans: ["family_plus"],
      holders: ["family"],
    };
    expect(readCoupon({ ...draft, unit: "week" }, limits)).toEqual({
      values: {
        code: "FREE-1",
        percent: 100,
        plans: ["family_plus"],
        holders: ["family"],
        startsOn: null,
        duration: { count: 2, unit: "week" },
        maxFamilies: 100,
      },
      wrong: {},
    });
    const endless = readCoupon({ ...draft, count: null, families: null }, limits);
    expect(endless.values).toMatchObject({ duration: null, maxFamilies: null });
    expect(endless.wrong).toEqual({});
  });

  it("says what is wrong", () => {
    const draft = { ...emptyCoupon(), code: "a b", percent: "101", count: "0", families: "" };
    expect(readCoupon(draft, limits).wrong).toEqual({
      code: "code",
      // Never all plans, or everyone, by accident
      plans: "choice",
      holders: "choice",
      percent: "number",
      duration: "number",
      families: "number",
    });
  });
});
