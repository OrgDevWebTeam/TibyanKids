// The Platform Admin's Subscriptions page: parents and their plans, to read only
// (docs/contracts/admin-subscriptions.md). It never changes a plan or a payment, and it answers with
// what the table shows: no email, no child, no billing address and nothing of PayPal.
import mongoose from "mongoose";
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

function row({ _id, name, emailVerifiedAt }, account) {
  const { type, state, plan, billedTo, hasMethod } = account ?? { type: FREE, state: null };
  const free = type === FREE;
  return {
    id: _id,
    name: name ?? null,
    type,
    state,
    activatedAt: emailVerifiedAt ?? null,
    // What one payment takes, as it was agreed. null: not known, which is not zero
    pays: free
      ? { amount: 0, currency: CURRENCY, cycle: null }
      : Number.isInteger(plan.priceCents)
        ? { amount: plan.priceCents, currency: CURRENCY, cycle: plan.cycle }
        : null,
    // Only the signed-in parent can buy a plan, with their own PayPal account. Without an account
    // to pay from, nobody is named as the payer
    payer: free || !hasMethod ? null : { type: "parent", name: billedTo ?? name ?? null },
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
    const filter = { $and: [PARENT_ACCOUNTS, ...(search ? [searchFilter(search)] : [])] };
    if (type) {
      const ids = [...plans]
        .filter(([, account]) => (type === FREE ? account.type !== FREE : account.type === type))
        .map(([parentId]) => new mongoose.Types.ObjectId(parentId));
      filter.$and.push({ _id: type === FREE ? { $nin: ids } : { $in: ids } });
    }
    const total = await User.countDocuments(filter).session(session);
    const users = await User.find(filter)
      .select("name emailVerifiedAt")
      // The last to be activated first. Not activated yet comes last
      .sort({ emailVerifiedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .session(session)
      .lean();
    return { totals, total, items: users.map((user) => row(user, plans.get(String(user._id)))) };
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
