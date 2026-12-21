// The platform's revenue, from the payments themselves (docs/contracts/admin-revenue.md). It only
// reads. Amounts are whole numbers of the currency's smallest unit, and different currencies are
// never added together.
import config from "../config/env.js";
import Family from "../Models/Family.js";
import Payment from "../Models/Payment.js";
import User from "../Models/User.js";
import { dayOf, startOfDay, addDays } from "../summaries/days.js";
import { PARENT_ACCOUNTS } from "./accountTypes.js";

/** Whether payments are only tried out here. The page then counts the test payments, and says so. */
export const isTest = () => ["mock", "sandbox"].includes(config.paypalMode);

/**
 * Received, also when it was given back later: the refund counts on its own day. A test payment moved
 * no money, so it is never counted together with real ones.
 */
export const received = () => ({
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
        receiptNumber: 1,
        paidWith: 1,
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
  const families = await Family.find({ _id: { $in: found.rows.map((row) => row.familyId) } })
    .select("parentId")
    .session(session)
    .lean();
  const parents = await User.find({ _id: { $in: families.map((family) => family.parentId) } })
    .select("name")
    .session(session)
    .lean();
  const names = new Map(parents.map((user) => [String(user._id), user.name]));
  const payers = new Map(
    families.map((family) => [String(family._id), names.get(String(family.parentId))]),
  );
  return {
    total: found.count[0]?.total ?? 0,
    items: found.rows.map(({ _id, familyId, kind, plan, receiptNumber, paidWith, record }) => ({
      id: _id + "-" + record.at.getTime() + (record.refund ? "-refund" : ""),
      at: record.at,
      type: record.refund ? "refund" : kind,
      amount: record.amountCents,
      plan,
      receipt: receiptNumber ?? null,
      // Already shortened when it was saved: "Visa •••• 1234"
      paidWith: paidWith ?? null,
      // null: the family deleted its account
      customer: payers.get(String(familyId)) ?? null,
    })),
  };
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
