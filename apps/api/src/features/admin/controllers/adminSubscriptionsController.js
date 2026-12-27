// The Platform Admin's Subscriptions page: parents and their plans
// (docs/contracts/admin-subscriptions.md). An admin can change or cancel a parent's plan, and never
// takes a payment or gives one back. The list answers with what the table shows: no email of the account, no child, no billing address, no card number beyond
// the last 4 digits, and no key of PayPal.
import mongoose from "mongoose";
import Family from "../../accounts/models/Family.js";
import Payment from "../../billing/models/Payment.js";
import User from "../../accounts/models/User.js";
import { shownMethod } from "../../billing/services/payments.js";
import { payersOf } from "../../billing/services/payers.js";
import { nameOf } from "../../billing/services/plans.js";
import { CURRENCY } from "../../billing/services/planLines.js";
import { nextPaymentOf } from "../../billing/services/quote.js";
import {
  FREE,
  PARENT_ACCOUNTS,
  atOneMoment,
  readAccounts,
} from "../../billing/services/accountTypes.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { searchFilter } from "../services/adminUsers.js";

// A receipt number is only given to a payment that went through
const RECEIPT = /^TK-\d{4}-\d{6,}$/i;

const PAID = { receiptNumber: { $exists: true } };

/** The latest receipt of each parent on the page. */
async function lastReceipts(userIds, session) {
  const families = await Family.find({ parentId: { $in: userIds } })
    .select("parentId")
    .session(session)
    .lean();
  const rows = await Payment.aggregate([
    { $match: { ...PAID, familyId: { $in: families.map((family) => family._id) } } },
    { $sort: { paidAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$familyId",
        number: { $first: "$receiptNumber" },
        paidAt: { $first: "$paidAt" },
        refunded: { $first: { $eq: ["$status", "refunded"] } },
        amount: { $first: "$amountCents" },
        currency: { $first: "$currency" },
        coupon: { $first: "$coupon" },
      },
    },
  ]).session(session);
  const byFamily = new Map(
    rows.map(({ _id, amount, coupon, ...receipt }) => [
      String(_id),
      // What was really charged, and the coupon that made it less
      { ...receipt, amount: amount ?? null, coupon: coupon ?? null },
    ]),
  );
  return new Map(
    families.map((family) => [String(family.parentId), byFamily.get(String(family._id))]),
  );
}

/** The parents a search finds: by name, email or id, or by the number of a receipt. */
async function searched(search, session) {
  if (!RECEIPT.test(search)) return searchFilter(search);
  const payment = await Payment.findOne({ receiptNumber: { $eq: search.toUpperCase() } })
    .select("familyId")
    .session(session)
    .lean();
  const family =
    payment?.familyId &&
    (await Family.findById(payment.familyId).select("parentId").session(session).lean());
  return { _id: family?.parentId ?? null };
}

/** One family's subscription, as a row of the list. */
function row({ _id, name }, account, { activated, startedAt, paying, receipt }) {
  const { type, state, plan, billedTo, method, coupon } = account ?? { type: FREE, state: null };
  // A plan an admin gave costs nothing and is paid with nothing
  const free = type === FREE || state === "granted";
  const next = free ? null : nextPaymentOf(account.subscription);
  return {
    id: _id,
    name: name ?? null,
    type,
    state,
    // The first payment of the plan that is open. A coupon can have covered it
    activated: activated ?? null,
    // The first one that took money
    paymentStartedAt: startedAt ?? null,
    // Whether money came in for the time that is open now
    paying,
    // What one payment takes, as it was agreed. null: not known, which is not zero
    pays: free
      ? { amount: 0, currency: CURRENCY, cycle: null }
      : Number.isInteger(plan.priceCents)
        ? { amount: plan.priceCents, currency: CURRENCY, cycle: plan.cycle }
        : null,
    // What is taken next, after its coupon. null: nothing is
    nextPayment: next && { at: next.at, amount: next.cents, currency: CURRENCY },
    // Taken off the next payment. A cancelled plan has none
    nextCoupon:
      free || !coupon || state === "cancelled"
        ? null
        : { code: coupon.code, percent: coupon.percent },
    // Already shortened when it was saved: "Visa •••• 1234", "sa•••@example.com"
    method: free || !method ? null : { ...shownMethod(method), brand: method.brand ?? null },
    // The name on the receipts, for a plan with a way to pay
    payer: free || !method ? null : { type: "parent", name: billedTo ?? name ?? null },
    receipt: receipt ?? null,
  };
}

/** The subscriptions, filtered and by page, with the totals of the same moment. */
export async function searchSubscriptions(req, res) {
  // A POST because the search can be a name or an email, and an address ends up in logs
  const { search, type, page, limit } = req.body;
  const answer = await atOneMoment(async (session) => {
    const { plans, totals } = await readAccounts(session);
    const filter = {
      $and: [PARENT_ACCOUNTS, ...(search ? [await searched(search, session)] : [])],
    };
    if (type) {
      const ids = [...plans]
        .filter(([, account]) => (type === FREE ? account.type !== FREE : account.type === type))
        .map(([parentId]) => new mongoose.Types.ObjectId(parentId));
      filter.$and.push({ _id: type === FREE ? { $nin: ids } : { $in: ids } });
    }
    const total = await User.countDocuments(filter).session(session);
    // The last activated first, then everyone without a payment, the newest account first
    const { activated, starts, paying: payers } = await payersOf(plans, session);
    const withPlan = (
      await User.find({ $and: [filter, { _id: { $in: [...activated.keys()] } }] })
        .select("name")
        .session(session)
        .lean()
    ).sort(
      (a, b) =>
        activated.get(String(b._id)).at - activated.get(String(a._id)).at ||
        (String(a._id) < String(b._id) ? 1 : -1),
    );
    const from = (page - 1) * limit;
    const users = withPlan.slice(from, from + limit);
    if (users.length < limit)
      users.push(
        ...(await User.find({ $and: [filter, { _id: { $nin: [...activated.keys()] } }] })
          .select("name")
          .sort({ _id: -1 })
          .skip(Math.max(0, from - withPlan.length))
          .limit(limit - users.length)
          .session(session)
          .lean()),
      );
    const receipts = await lastReceipts(
      users.map((user) => user._id),
      session,
    );
    const payingTypes = {};
    for (const parentId of payers) {
      const { type: name } = plans.get(parentId);
      payingTypes[name] = (payingTypes[name] ?? 0) + 1;
    }
    return {
      totals,
      // Of those on a plan. Not a trial, a plan that was given, or one a coupon made free
      paying: { total: payers.size, types: payingTypes },
      total,
      items: users.map((user) => {
        const id = String(user._id);
        return row(user, plans.get(id), {
          activated: activated.get(id),
          startedAt: starts.get(id),
          paying: payers.has(id),
          receipt: receipts.get(id),
        });
      }),
    };
  });
  const types = Object.keys(answer.totals.types);
  res.set("Cache-Control", "no-store").json({
    status: "success",
    ...answer,
    types,
    // The plans can be renamed, added and deleted, so the page gets their names here
    names: Object.fromEntries(types.map((type) => [type, nameOf(type)])),
    timeZone: settings.timeZone,
    page,
    pages: Math.ceil(answer.total / limit),
  });
}
