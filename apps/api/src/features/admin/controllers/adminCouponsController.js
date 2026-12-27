// The Platform Admin's coupons (docs/contracts/admin-coupons.md). Each is made, turned off or on, or
// deleted by itself, with the password and an audit event.
import mongoose from "mongoose";
import Coupon from "../../billing/models/Coupon.js";
import { stateOf } from "../../billing/services/coupons.js";
import { addDaysTo, addMonths } from "../../billing/services/periods.js";
import { moneyByCoupon } from "../../billing/services/revenue.js";
import { nameOf, planValues } from "../../billing/services/plans.js";
import { CURRENCY, CUSTOM_KEY, FREE_KEY, PLAN_LIMITS } from "../../billing/services/planLines.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { dayOf, startOfDay } from "../../../shared/days.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { asActiveAdmin } from "../services/adminUsers.js";

/** Plans by key, with their names. */
const named = (keys) => keys.map((key) => ({ key, name: nameOf(key) }));
/** What a coupon can be for, and who can have it: the last also without a plan. */
const plansNow = () => [...planValues().plans.map(({ key }) => key), CUSTOM_KEY];
/** The plans a coupon can be kept for: the free one and those on sale. */
export const holdersNow = () => [FREE_KEY, ...plansNow()];

const NO_MONEY = { payments: 0, free: 0, off: 0, charged: 0 };

/** A coupon as the admin sees it. */
const show = (coupon, now, money = NO_MONEY) => ({
  id: String(coupon._id),
  code: coupon.code,
  percent: coupon.percent,
  plans: named(coupon.plans),
  holders: named(coupon.holders ?? []),
  startsAt: coupon.startsAt,
  endsAt: coupon.endsAt,
  duration: coupon.duration && { count: coupon.duration.count, unit: coupon.duration.unit },
  maxFamilies: coupon.maxFamilies,
  used: coupon.used,
  // What it did to the payments. A family that keeps it for its next one is in `used` only
  money,
  state: stateOf(coupon, now),
  createdAt: coupon.createdAt,
});

/** GET /admin/coupons: all of them, the newest first. */
export async function listCoupons(_req, res) {
  const now = new Date();
  const money = await moneyByCoupon(CURRENCY);
  const coupons = await Coupon.find().sort({ createdAt: -1, _id: -1 }).lean();
  res.set("Cache-Control", "no-store").json({
    status: "success",
    coupons: coupons.map((coupon) => show(coupon, now, money.get(coupon.code))),
    currency: CURRENCY,
    plans: named(plansNow()),
    holders: named(holdersNow()),
    limits: {
      code: PLAN_LIMITS.couponCode,
      percent: PLAN_LIMITS.couponPercent,
      duration: PLAN_LIMITS.couponDuration,
      families: PLAN_LIMITS.couponFamilies,
    },
    timeZone: settings.timeZone,
  });
}

/** The date so many days, weeks, months or years later. */
const after = (date, { count, unit }) =>
  unit === "day" || unit === "week"
    ? addDaysTo(date, unit === "week" ? count * 7 : count)
    : addMonths(date, unit === "year" ? count * 12 : count);

/** When a coupon opens and closes. One that starts on a day also ends when a day begins. */
function timesOf(startsOn, duration, now) {
  if (!startsOn) return { startsAt: now, endsAt: duration && after(now, duration) };
  const { timeZone } = settings;
  if (startsOn < dayOf(now, timeZone)) throw new AppError(400, "The first day is over already");
  const end = duration && after(new Date(`${startsOn}T00:00:00Z`), duration);
  return {
    startsAt: startOfDay(startsOn, timeZone),
    endsAt: end && startOfDay(end.toISOString().slice(0, 10), timeZone),
  };
}

/** A coupon in one line, for the audit log. */
const describe = ({ percent, plans, holders, endsAt, maxFamilies }) =>
  [
    `${percent}%`,
    plans.length ? plans.map((key) => nameOf(key).en).join(", ") : "all plans",
    holders.length ? `for ${holders.map((key) => nameOf(key).en).join(", ")}` : "for everyone",
    endsAt ? `until ${endsAt.toISOString().slice(0, 16)}Z` : "no end",
    maxFamilies === null ? "any number of families" : `${maxFamilies} families`,
  ].join("; ");

/** Writes a coupon's change in the audit log. */
const audit = (req, action, coupon, meta, session) =>
  recordAudit({
    actor: req.user,
    action,
    target: { type: "Coupon", id: coupon._id },
    meta: { field: coupon.code, ...meta, method: "password" },
    session,
  });

/** The answer after a change, with its audit event. */
const answer = (res, event, status = 200) =>
  res
    .status(status)
    .set("Cache-Control", "no-store")
    .json({ status: "success", auditId: event._id, auditedAt: event.createdAt });

/** POST /admin/coupons */
export async function createCoupon(req, res) {
  const { startsOn, duration, plans, ...rest } = req.body;
  const unknown = (keys, known) => keys.some((key) => !known.includes(key));
  if (unknown(plans, plansNow()) || unknown(rest.holders, holdersNow()))
    throw new AppError(400, "There is no such plan");
  const values = { ...rest, plans, duration, ...timesOf(startsOn, duration, new Date()) };
  try {
    const event = await asActiveAdmin(req, async (session) => {
      const [coupon] = await Coupon.create([values], { session });
      return audit(req, "coupon.created", coupon, { newValue: describe(coupon) }, session);
    });
    answer(res, event, 201);
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, "This code is taken", "code_taken");
    throw error;
  }
}

/** The coupon in the address, changed and written down, both or neither. */
const changing = (action, work) => async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Coupon not found");
  const event = await asActiveAdmin(req, async (session) => {
    const coupon = await Coupon.findById(req.params.id).session(session);
    if (!coupon) throw new AppError(404, "Coupon not found");
    return audit(req, action, coupon, await work(coupon, session), session);
  });
  answer(res, event);
};

/** Makes the handler that turns a coupon on or off. */
const turning = (action, date) =>
  changing(action, async (coupon, session) => {
    const oldValue = stateOf(coupon);
    if ((oldValue === "off") === Boolean(date()))
      throw new AppError(409, "Nothing to change", "stale");
    coupon.turnedOffAt = date();
    await coupon.save({ session });
    return { oldValue, newValue: stateOf(coupon) };
  });

/** POST /admin/coupons/:id/turn-off: it does not work any more. Families that used it keep their plan. */
export const turnOffCoupon = turning("coupon.turned_off", () => new Date());
/** POST /admin/coupons/:id/turn-on */
export const turnOnCoupon = turning("coupon.turned_on", () => null);

/** POST /admin/coupons/:id/delete: only one that nobody used. */
export const deleteCoupon = changing("coupon.deleted", async (coupon, session) => {
  const { deletedCount } = await Coupon.deleteOne({ _id: coupon._id, used: 0 }, { session });
  if (!deletedCount)
    throw new AppError(409, "Families used it. Turn it off instead", "coupon_in_use");
  return { oldValue: describe(coupon), newValue: "deleted" };
});
