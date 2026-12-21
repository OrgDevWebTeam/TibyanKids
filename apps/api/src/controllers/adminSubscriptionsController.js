// The Platform Admin's Subscriptions page: parents and their plans, to read only
// (docs/contracts/admin-subscriptions.md). It never changes a plan or a payment, and it answers with
// what the table shows: no email of the account, no child, no billing address, no card number beyond
// the last 4 digits, and no key of PayPal.
import mongoose from "mongoose";
import Family from "../Models/Family.js";
import Payment from "../Models/Payment.js";
import User from "../Models/User.js";
import { CURRENCY } from "../billing/plans.js";
import {
  ACCOUNT_TYPES,
  FREE,
  PARENT_ACCOUNTS,
  atOneMoment,
  readAccounts,
} from "../billing/accountTypes.js";
import { settings } from "../config/platformSettings.js";
import { searchFilter } from "./adminUserController.js";

// A receipt number is only given to a payment that went through
const RECEIPT = /^TK-\d{4}-\d{6,}$/i;
const PAID = { receiptNumber: { $exists: true } };

/** When the payments of each family's plan began: the last start, or the first payment of a trial. */
async function paymentStarts(plans, session) {
  const parents = new Map(
    [...plans]
      .filter(([, account]) => account.type !== FREE)
      .map(([parentId, account]) => [String(account.familyId), parentId]),
  );
  const rows = await Payment.aggregate([
    {
      $match: {
        ...PAID,
        familyId: { $in: [...parents.keys()].map((id) => new mongoose.Types.ObjectId(id)) },
      },
    },
    {
      $group: {
        _id: "$familyId",
        first: { $min: "$paidAt" },
        started: { $max: { $cond: [{ $eq: ["$kind", "start"] }, "$paidAt", null] } },
      },
    },
  ]).session(session);
  return new Map(rows.map((row) => [parents.get(String(row._id)), row.started ?? row.first]));
}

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
      },
    },
  ]).session(session);
  const byFamily = new Map(rows.map(({ _id, ...receipt }) => [String(_id), receipt]));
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

function row({ _id, name }, account, startedAt, receipt) {
  const { type, state, plan, billedTo, method } = account ?? { type: FREE, state: null };
  const free = type === FREE;
  return {
    id: _id,
    name: name ?? null,
    type,
    state,
    paymentStartedAt: startedAt ?? null,
    // What one payment takes, as it was agreed. null: not known, which is not zero
    pays: free
      ? { amount: 0, currency: CURRENCY, cycle: null }
      : Number.isInteger(plan.priceCents)
        ? { amount: plan.priceCents, currency: CURRENCY, cycle: plan.cycle }
        : null,
    // Already shortened when it was saved: "Visa •••• 1234", "sa•••@example.com"
    method:
      free || !method
        ? null
        : { provider: method.provider, brand: method.brand ?? null, label: method.label },
    // The name on the receipts, for a plan with a way to pay
    payer: free || !method ? null : { type: "parent", name: billedTo ?? name ?? null },
    receipt: receipt ?? null,
  };
}

/**
 * POST /admin/subscriptions/search. A POST although it changes nothing: the search can be a name or
 * an email, and an address ends up in logs. The rows, the count and the totals are of one moment.
 */
export async function searchSubscriptions(req, res) {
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
    // The last to start paying first, then everyone without a payment, the newest account first
    const starts = await paymentStarts(plans, session);
    const paying = (
      await User.find({ $and: [filter, { _id: { $in: [...starts.keys()] } }] })
        .select("name")
        .session(session)
        .lean()
    ).sort(
      (a, b) =>
        starts.get(String(b._id)) - starts.get(String(a._id)) ||
        (String(a._id) < String(b._id) ? 1 : -1),
    );
    const from = (page - 1) * limit;
    const users = paying.slice(from, from + limit);
    if (users.length < limit)
      users.push(
        ...(await User.find({ $and: [filter, { _id: { $nin: [...starts.keys()] } }] })
          .select("name")
          .sort({ _id: -1 })
          .skip(Math.max(0, from - paying.length))
          .limit(limit - users.length)
          .session(session)
          .lean()),
      );
    const receipts = await lastReceipts(
      users.map((user) => user._id),
      session,
    );
    return {
      totals,
      total,
      items: users.map((user) => {
        const id = String(user._id);
        return row(user, plans.get(id), starts.get(id), receipts.get(id));
      }),
    };
  });
  res.set("Cache-Control", "no-store").json({
    status: "success",
    ...answer,
    types: ACCOUNT_TYPES,
    timeZone: settings.timeZone,
    page,
    pages: Math.ceil(answer.total / limit),
  });
}
