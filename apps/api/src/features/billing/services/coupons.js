// Coupons (docs/contracts/admin-coupons.md): a percentage off one payment, up to all of it, once for
// each family. It is typed when a plan is bought or made bigger, or for the next payment of a plan.
import mongoose from "mongoose";
import Coupon, { CouponUse } from "../models/Coupon.js";
import AppError from "../../../shared/AppError.js";
import { FREE_KEY } from "./planLines.js";
import { offOf } from "./quote.js";

/** What a coupon is now. Only a live one works. */
export function stateOf({ turnedOffAt, startsAt, endsAt, maxFamilies, used }, now = new Date()) {
  if (turnedOffAt) return "off";
  if (endsAt && endsAt <= now) return "expired";
  if (maxFamilies !== null && used >= maxFamilies) return "used_up";
  return startsAt > now ? "scheduled" : "live";
}

// A coupon comes off money that is paid today, or off the first payment after a trial
const isPaidToday = ({ kind, todayCents }) =>
  ["start", "upgrade", "switch"].includes(kind) && todayCents > 0;
const takesOne = (quote) => quote.kind === "trial" || isPaidToday(quote);
const has = (keys, key) => !keys?.length || keys.includes(key);

/**
 * The coupon a family typed, or why it does not work.
 * @param {string} key     the plan that is paid
 * @param {string} holder  the plan the family has now (holderOf in quote.js)
 */
export async function couponFor(code, key, { familyId, holder = FREE_KEY, now }) {
  const coupon = await Coupon.findOne({ code: { $eq: code } }).lean();
  const use = coupon && (await CouponUse.findOne({ couponId: coupon._id, familyId }).lean());
  if (use?.done) throw new AppError(409, "This coupon was already used", "coupon_used");
  const state = coupon && stateOf(coupon, now);
  // The last place can be this family's own, kept for a payment
  if (state === "used_up" && !use)
    throw new AppError(409, "This coupon has no uses left", "coupon_used_up");
  if (!["live", "used_up"].includes(state))
    throw new AppError(409, "This coupon does not work", "coupon_invalid");
  if (!has(coupon.holders, holder))
    throw new AppError(409, "This coupon is for families on another plan", "coupon_not_yours");
  if (!has(coupon.plans, key))
    throw new AppError(409, "This coupon is for another plan", "coupon_other_plan");
  return coupon;
}

/**
 * The quote with the coupon the parent typed. `takesCoupon` says whether there is a
 * payment for one: the page always asks then, and says why a code does not work.
 * @param {string} [code]  as typed; not given for a quote without one
 */
export async function withCoupon(quote, code, { familyId, holder = FREE_KEY, now }) {
  const plan = quote.change?.plan;
  if (!code) return { ...quote, takesCoupon: takesOne(quote) };
  if (!takesOne(quote))
    throw new AppError(409, "Nothing is paid now that a coupon can lower", "coupon_invalid");
  const { percent } = await couponFor(code, plan.key, { familyId, holder, now });
  if (quote.kind === "trial") {
    // Kept with the trial, and taken off when it ends (renewalOf in quote.js)
    const offCents = offOf(plan.priceCents, { percent });
    return {
      ...quote,
      takesCoupon: true,
      coupon: { code, percent, offCents },
      nextPaymentCents: quote.nextPaymentCents - offCents,
      change: { ...quote.change, coupon: { code, percent } },
    };
  }
  const offCents = offOf(quote.todayCents, { percent });
  return {
    ...quote,
    takesCoupon: true,
    coupon: { code, percent, offCents },
    todayCents: quote.todayCents - offCents,
    // What was really paid, so a later change never gives back more than that
    change: { ...quote.change, paidCents: (quote.paidCents ?? plan.priceCents) - offCents },
  };
}

/**
 * Takes a place of the coupon for a family, before its payment. Two families never get the last one.
 * A place this family has already, from a payment with no end yet, is the same one.
 */
export const holdCoupon = (code, familyId) =>
  mongoose.connection.transaction(async (session) => {
    const coupon = await Coupon.findOne({ code: { $eq: code } }).session(session);
    if (coupon && (await CouponUse.exists({ couponId: coupon._id, familyId }).session(session)))
      return;
    const { modifiedCount } = await Coupon.updateOne(
      {
        code: { $eq: code },
        turnedOffAt: null,
        $or: [{ maxFamilies: null }, { $expr: { $lt: ["$used", "$maxFamilies"] } }],
      },
      { $inc: { used: 1 } },
      { session },
    );
    if (!modifiedCount) throw new AppError(409, "This coupon has no uses left", "coupon_used_up");
    await CouponUse.create([{ couponId: coupon._id, familyId }], { session });
  });

/** The coupon was used, or is kept for the next payment. Doing it twice changes nothing. */
export const keepCoupon = (code, familyId) =>
  mongoose.connection.transaction(async (session) => {
    const coupon = await Coupon.findOne({ code: { $eq: code } }).session(session);
    if (!coupon) return;
    const { upsertedCount } = await CouponUse.updateOne(
      { couponId: coupon._id, familyId },
      { $set: { done: true } },
      { session, upsert: true },
    );
    // Paid long after we gave up on the payment, so its place was given back
    if (upsertedCount)
      await Coupon.updateOne({ _id: coupon._id }, { $inc: { used: 1 } }, { session });
  });

/** The payment did not go through, or the family never used it: the place is free again. */
export const giveBackCoupon = (code, familyId, { done = false } = {}) =>
  mongoose.connection.transaction(async (session) => {
    const coupon = await Coupon.findOne({ code: { $eq: code } }).session(session);
    if (!coupon) return;
    const { deletedCount } = await CouponUse.deleteOne(
      { couponId: coupon._id, familyId, ...(done ? {} : { done: false }) },
      { session },
    );
    if (deletedCount)
      await Coupon.updateOne({ _id: coupon._id }, { $inc: { used: -1 } }, { session });
  });

/**
 * A coupon kept for the next payment goes with the plan it was typed for. When that plan changes first,
 * the family gets it back. `usedCode` is the coupon of the payment that changed the plan.
 */
export async function giveBackKept(subscription, familyId, usedCode) {
  const kept = subscription?.coupon;
  if (!kept || kept.code === usedCode) return;
  try {
    await giveBackCoupon(kept.code, familyId, { done: true });
  } catch (error) {
    // Counting a coupon never stops a family from getting what it paid for
    console.error("Could not give back coupon %s: %s", kept.code, error.message);
  }
}
