import { withAccount } from "../services/billingLock.js";
import {
  assertNothingPending,
  confirmPayment,
  findPending,
  methodOf,
} from "../services/payments.js";
import { PayPalRefused, PayPalUnclear } from "../services/paypalAnswers.js";
import { isLive } from "../services/quote.js";
import { renew } from "../services/renewals.js";
import { showPayment } from "../services/showBilling.js";
import { BILLING_LIMITS } from "../models/BillingAccount.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import AppError from "../../../shared/AppError.js";
import { paypalOf, audit, answer } from "./subscriptionController.js";

// PayPal keeps an approval open this long
const SETUP_MS = 3 * 60 * 60 * 1000;

/** PayPal's problem is not the parent's mistake: a clear answer, and the details in our log. */
async function atPayPal(work) {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof PayPalRefused || error instanceof PayPalUnclear)) throw error;
    console.error("PayPal:", error.message);
    throw new AppError(502, "PayPal is not available, try again", "paypal_unavailable");
  }
}

/**
 * POST …/methods: starts saving a way to pay. For a PayPal account the parent goes to `approveUrl`
 * and comes back. For a card, PayPal's fields on our page fill `setupToken`, so the card never
 * reaches this server.
 */
export async function startMethod(req, res) {
  const client = paypalOf(req);
  const { language, type, testCard } = req.body;
  if (type === "card" && !req.app.locals.cardPayments) {
    throw new AppError(409, "Cards are not accepted yet", "cards_off");
  }
  if (testCard && !client.isMock) {
    throw new AppError(409, "This is for test payments only", "test_only");
  }
  const back = (result) => {
    const url = new URL(`/${language}/dashboard/subscription/paypal`, settings.siteAddress);
    url.searchParams.set("result", result);
    return url.href;
  };
  const setup = await withAccount(req.family._id, async (account) => {
    if (account.methods.length >= BILLING_LIMITS.methods) {
      throw new AppError(409, "Remove an account before adding another", "too_many_methods");
    }
    const urls = { returnUrl: back("approved"), cancelUrl: back("cancelled") };
    const started = await atPayPal(() =>
      type === "paypal"
        ? client.startSetup({ ...urls, language })
        : client.startCardSetup(client.isMock ? { testCard } : urls),
    );
    account.setup = { id: started.id, startedAt: new Date() };
    return started;
  });
  res.status(201).json({
    status: "success",
    ...(type === "paypal" ? { approveUrl: setup.approveUrl } : { setupToken: setup.id }),
  });
}

/**
 * POST …/methods/finish: the parent is back from PayPal, or PayPal's fields took the card. Nothing is
 * taken from the request: the approval that counts is the one this family started. The answer says
 * which method it is (`methodId`).
 */
export async function finishMethod(req, res) {
  const client = paypalOf(req);
  const methodId = await withAccount(req.family._id, async (account) => {
    const { setup } = account;
    if (!setup || Date.now() - setup.startedAt > SETUP_MS) {
      throw new AppError(409, "Start adding the account again", "setup_expired");
    }
    let saved;
    try {
      saved = await client.finishSetup(setup.id);
    } catch (error) {
      // 4xx: the parent did not approve it
      if (error instanceof PayPalRefused && error.status < 500) {
        throw new AppError(409, "PayPal did not approve it", "not_approved");
      }
      await atPayPal(() => Promise.reject(error));
    }
    account.setup = null;
    // The same account again keeps its place
    if (!account.methods.some((method) => method.vaultId === saved.vaultId)) {
      account.methods.push({ ...saved, addedAt: new Date() });
    }
    const method = account.methods.find((item) => item.vaultId === saved.vaultId);
    // The only account, or the one added because the last payment failed
    const first = !methodOf(account);
    if (first || account.subscription?.status === "past_due") account.defaultMethodId = method._id;
    await account.save();
    await audit(req, "billing.method_added");
    await payWhatIsDue(client, account);
    return String(method._id);
  });
  await answer(req, res, { methodId });
}

/** With a new way to pay, an unpaid plan is tried at once, not in three days. */
async function payWhatIsDue(client, account) {
  if (account.subscription?.status !== "past_due") return;
  if (await findPending(account.familyId)) return;
  await renew(client, account, new Date());
}

const methodFrom = (account, id) => {
  const method = methodOf(account, id);
  if (!method) throw new AppError(404, "Payment method not found");
  return method;
};

export async function makeDefault(req, res) {
  const client = paypalOf(req);
  await withAccount(req.family._id, async (account) => {
    const method = methodFrom(account, req.params.methodId);
    if (method._id.equals(account.defaultMethodId)) return;
    account.defaultMethodId = method._id;
    await account.save();
    await payWhatIsDue(client, account);
  });
  await answer(req, res);
}

export async function removeMethod(req, res) {
  const client = paypalOf(req);
  await withAccount(req.family._id, async (account) => {
    const method = methodFrom(account, req.params.methodId);
    await assertNothingPending(req.family._id);
    const isDefault = method._id.equals(account.defaultMethodId);
    // A plan that renews needs a way to pay. Without one, the only account can go too.
    const { subscription } = account;
    const renews = isLive(subscription) && !subscription.cancelledAt && !subscription.granted;
    if (isDefault && (renews || account.methods.length > 1)) {
      throw new AppError(409, "Make another account the default first", "is_default");
    }
    await atPayPal(() => client.removeMethod(method.vaultId));
    account.methods.pull(method._id);
    if (isDefault) account.defaultMethodId = null;
    await account.save();
    await audit(req, "billing.method_removed");
  });
  await answer(req, res);
}

export async function saveDetails(req, res) {
  await withAccount(req.family._id, (account) => {
    account.details = req.body;
  });
  await answer(req, res);
}

/** POST …/check-payment: asks PayPal again about a payment with no answer yet. */
export async function checkPayment(req, res) {
  const client = paypalOf(req);
  const payment = await withAccount(req.family._id, async (account) => {
    const pending = await findPending(req.family._id);
    return pending && confirmPayment(client, account, pending);
  });
  await answer(req, res, { payment: payment && showPayment(payment) });
}
