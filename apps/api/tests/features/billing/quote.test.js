import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addMonths, daysBetween } from "../../../src/features/billing/services/periods.js";
import {
  catalog,
  planForSale,
  planFrom,
  planToday,
} from "../../../src/features/billing/services/plans.js";
import { quoteFor, renewalOf } from "../../../src/features/billing/services/quote.js";

const date = (text) => new Date(`${text}T09:00:00Z`);
const day = (value) => value.toISOString().slice(0, 10);
const plan = (key, cycle = "monthly") => planFrom({ key, cycle });

/** A plan paid from 18 November to 18 December 2026: the design's example, seen on 2 December. */
const current = (overrides = {}) => ({
  status: "active",
  plan: plan("family"),
  periodStart: date("2026-11-18"),
  periodEnd: date("2026-12-18"),
  anchorDay: 18,
  ...overrides,
});
const on = { now: date("2026-12-02"), trialDays: 0 };

describe("plans", () => {
  it("has the design's prices", () => {
    const prices = catalog().plans.map((item) => [item.key, item.monthlyCents, item.yearlyCents]);
    assert.deepEqual(prices, [
      ["starter", 900, 8100],
      ["family", 1900, 17100],
      ["family_plus", 2900, 26100],
    ]);
  });

  it("prices everything in a custom plan by itself, for each child", () => {
    const custom = planFrom({
      key: "custom",
      cycle: "six_months",
      children: 2,
      planets: { quran: 30, story: 5 },
      oneToOne: 2,
      groupSessions: 4,
      teacherReview: true,
      levelUp: false,
    });
    // The profile, two planets, 7 times 5 minutes, the sessions and the review
    const oneChild = 200 + 2 * 200 + 7 * 50 + 2 * 300 + 4 * 150 + 300;
    assert.equal(custom.monthlyCents, 2 * oneChild);
    assert.equal(custom.priceCents, 24990);
    assert.deepEqual(
      custom.items.map(({ label, count }) => [label.en, count]),
      [
        ["Children", 2],
        ["Minutes a day on Quran", 30],
        ["Minutes a day on Story", 5],
        ["One-to-one sessions a month for each child", 2],
        ["Group sessions a month for each child", 4],
        ["Teacher review", null],
      ],
    );
  });

  it("keeps a custom plan from before there were picks at the price it was bought for", () => {
    const old = {
      key: "custom",
      cycle: "monthly",
      children: 2,
      sessions: 3,
      trackList: ["quran"],
      monthlyCents: 1700,
      priceCents: 1700,
    };
    assert.equal(planToday(old), old);
    const again = { key: "custom", cycle: "monthly" };
    assert.equal(planForSale(again, old), old);
    assert.throws(() => planForSale(again, null), { statusCode: 400 });
  });

  it("keeps six months for the custom plan", () => {
    assert.throws(() => planFrom({ key: "family", cycle: "six_months" }), { statusCode: 400 });
  });
});

describe("periods", () => {
  it("pays on the last day of a short month, and on the 31st again after", () => {
    const february = addMonths(date("2027-01-31"), 1, 31);
    assert.equal(day(february), "2027-02-28");
    assert.equal(day(addMonths(february, 1, 31)), "2027-03-31");
  });

  it("counts calendar days, never below 0", () => {
    assert.equal(daysBetween(date("2026-12-02"), date("2026-12-18")), 16);
    assert.equal(daysBetween(date("2026-12-18"), date("2026-12-02")), 0);
  });
});

describe("quoteFor", () => {
  it("starts a plan at its whole price", () => {
    const quote = quoteFor(null, plan("family"), on);
    assert.equal(quote.kind, "start");
    assert.equal(quote.todayCents, 1900);
    assert.equal(day(quote.nextPaymentAt), "2027-01-02");
  });

  it("starts a trial without a payment", () => {
    const quote = quoteFor(null, plan("family"), { ...on, trialDays: 7 });
    assert.equal(quote.kind, "trial");
    assert.equal(quote.todayCents, 0);
    assert.equal(quote.nextPaymentCents, 1900);
    assert.equal(day(quote.nextPaymentAt), "2026-12-09");
  });

  it("takes only the difference for the days left when going up ($5.33)", () => {
    const quote = quoteFor(current(), plan("family_plus"), on);
    assert.equal(quote.kind, "upgrade");
    assert.equal(quote.todayCents, 533);
    assert.equal(quote.unusedDays, 16);
    assert.deepEqual(quote.nextPaymentAt, date("2026-12-18"));
  });

  it("takes the unused days off a yearly payment ($160.87)", () => {
    const quote = quoteFor(current(), plan("family", "yearly"), on);
    assert.equal(quote.kind, "switch");
    assert.equal(quote.creditCents, 1013);
    assert.equal(quote.todayCents, 16087);
    assert.equal(day(quote.nextPaymentAt), "2027-12-02");
  });

  it("waits for the end of the paid time when going down, and takes nothing", () => {
    for (const smaller of [plan("starter"), plan("starter", "yearly")]) {
      const quote = quoteFor(current(), smaller, on);
      assert.equal(quote.kind, "scheduled");
      assert.equal(quote.todayCents, 0);
      assert.deepEqual(quote.startsAt, date("2026-12-18"));
    }
    const yearly = current({ plan: plan("family", "yearly"), periodEnd: date("2027-11-18") });
    assert.equal(quoteFor(yearly, plan("family"), on).kind, "scheduled");
  });

  it("refuses the same plan, and a cancelled or a paused one", () => {
    assert.throws(() => quoteFor(current(), plan("family"), on), { statusCode: 409 });
    const cancelled = current({ cancelledAt: on.now });
    assert.throws(() => quoteFor(cancelled, plan("family_plus"), on), { statusCode: 409 });
    const pausing = current({ resumesAt: date("2027-01-18") });
    assert.throws(() => quoteFor(pausing, plan("family_plus"), on), { statusCode: 409 });
  });

  it("pays an unpaid plan in full, from the day it was due", () => {
    const due = current({ status: "past_due", periodEnd: date("2026-12-01"), anchorDay: 1 });
    const quote = quoteFor(due, plan("family"), on);
    assert.equal(quote.todayCents, 1900);
    assert.equal(day(quote.nextPaymentAt), "2027-01-01");
  });

  it("renews with the plan the family chose for later", () => {
    const quote = renewalOf(current({ pendingPlan: plan("starter") }), date("2026-12-18"));
    assert.equal(quote.todayCents, 900);
    assert.equal(quote.change.plan.key, "starter");
  });
});
