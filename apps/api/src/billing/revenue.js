// The platform's revenue, from the payments themselves (docs/contracts/admin-revenue.md). It only
// reads. Amounts are whole numbers of the currency's smallest unit, and different currencies are
// never added together.
import Payment from "../Models/Payment.js";
import User from "../Models/User.js";
import { dayOf, startOfDay, addDays } from "../summaries/days.js";
import { PARENT_ACCOUNTS } from "./accountTypes.js";

// Received, also when it was given back later: the refund counts on its own day. A payment made with
// PayPal's test accounts, or without PayPal, moved no money
export const RECEIVED = Object.freeze({
  mode: "live",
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
    { $match: { ...RECEIVED, paidAt: within } },
    { $group: { _id: key("$paidAt"), amount: { $sum: "$amountCents" }, count: { $sum: 1 } } },
  ]).session(session);
  const refunds = await Payment.aggregate([
    { $match: { ...RECEIVED, refundedCents: { $gt: 0 } } },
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
    { $match: { ...RECEIVED, familyId: { $type: "objectId" } } },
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
  const payment = await Payment.findOne(RECEIVED)
    .sort({ paidAt: 1 })
    .select("paidAt")
    .session(session)
    .lean();
  const first = [user?.emailVerifiedAt, payment?.paidAt].filter(Boolean).sort((a, b) => a - b)[0];
  return first ? dayOf(first, timeZone) : null;
}
