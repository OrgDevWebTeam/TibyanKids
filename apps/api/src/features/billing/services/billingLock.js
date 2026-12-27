// One thing at a time on a family's payments. Two tabs, the billing job and PayPal's messages can all
// want to change the same plan, and a payment is slow: without this, a family could pay twice.
import BillingAccount from "../models/BillingAccount.js";
import AppError from "../../../shared/AppError.js";

// Longer than the slowest request to PayPal (a token and two calls, 20 seconds each). If the server
// stops in the middle, the family can go on after this.
const LEASE_MS = 90 * 1000;

/** Runs `work(account)` with the family's account, and saves the account after it. */
export async function withAccount(familyId, work) {
  await BillingAccount.updateOne({ familyId }, { $setOnInsert: { familyId } }, { upsert: true });

  const lockedUntil = new Date(Date.now() + LEASE_MS);
  const account = await BillingAccount.findOneAndUpdate(
    { familyId, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: new Date() } }] },
    { $set: { lockedUntil } },
    { returnDocument: "after" },
  ).select("+methods.vaultId +setup");
  if (!account) throw new AppError(409, "Another change is still being saved", "billing_busy");

  try {
    const result = await work(account);
    if (account.isModified()) await account.save();
    return result;
  } finally {
    await BillingAccount.updateOne(
      { _id: account._id, lockedUntil },
      { $set: { lockedUntil: null } },
    );
  }
}
