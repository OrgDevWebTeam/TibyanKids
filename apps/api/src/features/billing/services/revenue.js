// The platform's revenue, from the payments themselves (docs/contracts/admin-revenue.md). It only
// reads. Amounts are whole numbers of the currency's smallest unit, and different currencies are
// never added together.
import { nameOf } from "./plans.js";
import { paymentMode } from "./paymentAccount.js";
import { refundableCents } from "./refunds.js";
import Family from "../../accounts/models/Family.js";
import Payment from "../models/Payment.js";
import User from "../../accounts/models/User.js";
import { dayOf, startOfDay, addDays } from "../../../shared/days.js";
import { PARENT_ACCOUNTS } from "./accountTypes.js";

/** Whether payments are only tried out here. The page then counts the test payments, and says so. */
export const isTest = () => ["mock", "sandbox"].includes(paymentMode());

/**
 * Received, also when it was given back later: the refund counts on its own day. A test payment moved
 * no money, so it is never counted together with real ones. One a coupon covered brought in nothing.
 */
export const received = () => ({ ...settled(), amountCents: { $gt: 0 } });

/** The same, with the payments of 0 that a coupon covered. */
const settled = () => ({
  mode: isTest() ? { $in: ["mock", "sandbox"] } : "live",
  status: { $in: ["paid", "refunded"] },
  paidAt: { $type: "date" },
});

const instants = ({ from, to }, timeZone) => ({
  $gte: startOfDay(from, timeZone),
  $lt: startOfDay(addDays(to, 1), timeZone),
});

// Every refund as { amountCents, at }. One from before refunds had a date counts when the payment
// was last changed, which is the latest day it can have been
const REFUNDS = {
  $let: {
    vars: {
      dated: { $ifNull: ["$refunds", []] },
      rest: {
        $subtract: [{ $ifNull: ["$refundedCents", 0] }, { $sum: "$refunds.amountCents" }],
      },
    },
    in: {
      $concatArrays: [
        "$$dated",
        {
          $cond: [
            { $gt: ["$$rest", 0] },
            [{ amountCents: "$$rest", at: "$updatedAt", undated: true }],
            [],
          ],
        },
      ],
    },
  },
};

/**
 * What came in and went back on each day of a range, for each currency:
 * [{ day, currency, amount, payments, refunds }]. The days are the platform's.
 */
export async function moneyByDay(session, range, timeZone) {
  const within = instants(range, timeZone);
  const key = (at) => ({
    day: { $dateToString: { date: at, format: "%Y-%m-%d", timezone: timeZone } },
    currency: "$currency",
  });
  const payments = await Payment.aggregate([
    { $match: { ...received(), paidAt: within } },
    { $group: { _id: key("$paidAt"), amount: { $sum: "$amountCents" }, count: { $sum: 1 } } },
  ]).session(session);
  const refunds = await Payment.aggregate([
    { $match: { ...received(), refundedCents: { $gt: 0 } } },
    { $project: { currency: 1, refund: REFUNDS } },
    { $unwind: "$refund" },
    { $match: { "refund.at": within } },
    {
      $group: {
        _id: key("$refund.at"),
        amount: { $sum: "$refund.amountCents" },
        count: { $sum: 1 },
      },
    },
  ]).session(session);
  return [
    ...payments.map(({ _id, amount, count }) => ({ ..._id, amount, payments: count, refunds: 0 })),
    ...refunds.map(({ _id, amount, count }) => ({
      ..._id,
      amount: -amount,
      payments: 0,
      refunds: count,
    })),
  ];
}

/** The parents' names, by family; a family that deleted its account has none. */
async function payersOf(rows, session) {
  const families = await Family.find({ _id: { $in: rows.map((row) => row.familyId) } })
    .select("parentId")
    .session(session)
    .lean();
  const parents = await User.find({ _id: { $in: families.map((family) => family.parentId) } })
    .select("name")
    .session(session)
    .lean();
  const names = new Map(parents.map((user) => [String(user._id), user.name]));
  return new Map(
    families.map((family) => [String(family._id), names.get(String(family.parentId))]),
  );
}

/** One payment or refund, as the admin sees it. */
function showRecord(row, payers) {
  const { _id, plan, record } = row;
  return {
    id: _id + "-" + record.at.getTime() + (record.refund ? "-refund" : ""),
    at: record.at,
    type: record.refund ? "refund" : row.kind,
    amount: record.amountCents,
    plan,
    planName: row.name ?? nameOf(plan),
    receipt: row.receiptNumber ?? null,
    // Already shortened when it was saved: "Visa •••• 1234"
    paidWith: row.paidWith ?? null,
    // What it took off is not in the amount
    coupon: record.refund ? null : (row.coupon ?? null),
    customer: payers.get(String(row.familyId)) ?? null,
    // What an admin can give back. `waiting`: a refund PayPal has not finished
    refund: record.refund
      ? null
      : {
          paymentId: String(_id),
          left: refundableCents(row),
          refunded: row.refundedCents ?? 0,
          waiting: row.refundTry?.amountCents ?? null,
        },
  };
}

/**
 * One page of the records behind the revenue of a range, the last first: each payment on the day it
 * was received, and each refund, below zero, on the day it was made. So they add up to the revenue.
 */
export async function moneyRecords(session, { range, timeZone, currency, page, limit }) {
  const [found] = await Payment.aggregate([
    { $match: { ...received(), currency } },
    {
      $project: {
        familyId: 1,
        kind: 1,
        plan: "$plan.key",
        name: "$plan.name",
        receiptNumber: 1,
        paidWith: 1,
        coupon: 1,
        status: 1,
        mode: 1,
        captureId: 1,
        amountCents: 1,
        refundedCents: 1,
        refundTry: 1,
        record: {
          $concatArrays: [
            [{ at: "$paidAt", amountCents: "$amountCents", refund: false }],
            {
              $map: {
                input: REFUNDS,
                in: {
                  at: "$$this.at",
                  amountCents: { $multiply: ["$$this.amountCents", -1] },
                  refund: true,
                },
              },
            },
          ],
        },
      },
    },
    { $unwind: "$record" },
    { $match: { "record.at": instants(range, timeZone) } },
    {
      $facet: {
        count: [{ $count: "total" }],
        rows: [
          { $sort: { "record.at": -1, _id: -1, "record.amountCents": 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
        ],
      },
    },
  ]).session(session);
  const payers = await payersOf(found.rows, session);
  return {
    total: found.count[0]?.total ?? 0,
    items: found.rows.map((row) => showRecord(row, payers)),
  };
}

/**
 * What coupons did in a range: how many payments had one, how many of those were free, and what they
 * took off. None of it is revenue.
 */
export async function couponsIn(session, range, timeZone, currency) {
  const [found] = await Payment.aggregate([
    {
      $match: {
        ...settled(),
        paidAt: instants(range, timeZone),
        currency,
        "coupon.code": { $exists: true },
      },
    },
    { $group: { _id: null, ...COUPON_SUMS } },
    { $project: { _id: 0 } },
  ]).session(session);
  return found ?? { payments: 0, free: 0, off: 0, charged: 0 };
}

const COUPON_SUMS = {
  payments: { $sum: 1 },
  free: { $sum: { $cond: [{ $eq: ["$amountCents", 0] }, 1, 0] } },
  off: { $sum: "$coupon.offCents" },
  charged: { $sum: { $subtract: ["$amountCents", { $ifNull: ["$refundedCents", 0] }] } },
};

/** The same for each coupon, by its code, for all time. `charged` is less what was given back. */
export async function moneyByCoupon(currency) {
  const rows = await Payment.aggregate([
    { $match: { ...settled(), currency, "coupon.code": { $exists: true } } },
    { $group: { _id: "$coupon.code", ...COUPON_SUMS } },
  ]);
  return new Map(rows.map(({ _id, ...sums }) => [_id, sums]));
}

/** Parents who verified their email in the range: "Profile activated" in Subscriptions. */
export const newUsers = (session, range, timeZone) =>
  User.countDocuments({ ...PARENT_ACCOUNTS, emailVerifiedAt: instants(range, timeZone) }).session(
    session,
  );

/**
 * Parents whose first payment ever was received in the range. A family has one parent. A deleted
 * family is no longer on its payments, so it is not counted.
 */
export async function subscribedUsers(session, range, timeZone) {
  const [found] = await Payment.aggregate([
    { $match: { ...received(), familyId: { $type: "objectId" } } },
    { $group: { _id: "$familyId", first: { $min: "$paidAt" } } },
    { $match: { first: instants(range, timeZone) } },
    { $count: "total" },
  ]).session(session);
  return found?.total ?? 0;
}

/** The platform's first day: its first activated parent or first payment. null before either. */
export async function openedOn(session, timeZone) {
  const user = await User.findOne({ ...PARENT_ACCOUNTS, emailVerifiedAt: { $type: "date" } })
    .sort({ emailVerifiedAt: 1 })
    .select("emailVerifiedAt")
    .session(session)
    .lean();
  const payment = await Payment.findOne(received())
    .sort({ paidAt: 1 })
    .select("paidAt")
    .session(session)
    .lean();
  const first = [user?.emailVerifiedAt, payment?.paidAt].filter(Boolean).sort((a, b) => a - b)[0];
  return first ? dayOf(first, timeZone) : null;
}
