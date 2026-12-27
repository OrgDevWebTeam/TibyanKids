// Before a family is deleted: its plan ends and PayPal forgets its saved accounts, so nothing can be
// charged afterwards. Returns false when that could not be done, and then nothing is deleted.
import BillingAccount from "../models/BillingAccount.js";
import { withAccount } from "./billingLock.js";
import { findPending } from "./payments.js";

/** Removes a deleted family's billing; false while a payment is still open. */
export async function forgetBilling(client, familyId) {
  if (!(await BillingAccount.exists({ familyId }))) return true;
  try {
    return await withAccount(familyId, async (account) => {
      // Money may be on its way: deleting now would lose the payment
      if (await findPending(familyId)) return false;
      if (account.methods.length > 0 && !client) return false;
      for (const method of [...account.methods]) {
        await client.removeMethod(method.vaultId);
        account.methods.pull(method._id);
        account.defaultMethodId = null;
        await account.save();
      }
      return true;
    });
  } catch (error) {
    console.error("Could not close a family's payments:", error.message);
    return false;
  }
}
