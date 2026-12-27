// The PayPal business account that gets the parents' money, for the Platform Admin
// (docs/contracts/admin-payments.md). The secret goes in and never comes out again.
import BillingAccount from "../../billing/models/BillingAccount.js";
import Payment from "../../billing/models/Payment.js";
import PaymentSettings, { PAYMENT_SETTINGS_ID } from "../../billing/models/PaymentSettings.js";
import {
  clientOf,
  lockSecret,
  readAccount,
  usePayments,
} from "../../billing/services/paymentAccount.js";
import { PayPalRefused, PayPalUnclear } from "../../billing/services/paypalAnswers.js";
import { COMPANY_FIELDS } from "../validation/adminPaymentsValidation.js";
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { modesFor } from "../../../shared/settings/paypalRules.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { asActiveAdmin } from "../services/adminUsers.js";

/** The payment settings as the admin sees them, without the secrets. */
const show = async ({
  version,
  mode,
  clientId,
  clientSecret,
  webhookId,
  cards,
  company,
  bankAdded,
}) => ({
  version,
  mode,
  modes: modesFor(config.nodeEnv),
  clientId,
  // Whether there is one that can be read. Never the secret, or a part of it
  hasSecret: Boolean(clientSecret),
  hasWebhook: Boolean(webhookId),
  cards,
  company,
  bankAdded,
  // The parents who would have to add their card or account again with another PayPal account
  savedMethods: await BillingAccount.countDocuments({ "methods.0": { $exists: true } }),
});

/** GET /admin/payments */
export async function getPaymentAccount(_req, res) {
  res
    .set("Cache-Control", "no-store")
    .json({ status: "success", ...(await show(await readAccount())) });
}

/** The error when the settings changed since they were read. */
const stale = () => new AppError(409, "The payment settings changed. Check them again", "stale");
/** The error when PayPal refused the settings. */
const refusal = (status, code) =>
  new AppError(status, "PayPal did not accept these settings", code);

/** The account that would be saved. The secret stays when it is left empty, for the same client id. */
function wanted(before, { mode, clientId, clientSecret, cards, company, bankAdded }) {
  const sameApp = clientId === before.clientId;
  const next = {
    mode,
    clientId,
    clientSecret: clientSecret ?? (sameApp ? before.clientSecret : null),
    webhookId: sameApp && mode === before.mode ? before.webhookId : null,
    cards,
    company: company ?? before.company,
    bankAdded: bankAdded ?? before.bankAdded,
  };
  const paid = mode === "sandbox" || mode === "live";
  if (paid && !(next.clientId && next.clientSecret)) throw refusal(400, "keys_missing");
  return next;
}

/** Asks PayPal. A clear no is about the keys, anything else is a problem at PayPal. */
async function askPayPal(work, refused = "paypal_refused") {
  try {
    return await work();
  } catch (error) {
    console.error("PayPal settings:", error.message);
    if (error instanceof PayPalRefused) throw refusal(400, refused);
    if (error instanceof PayPalUnclear) throw refusal(502, "paypal_unavailable");
    throw error;
  }
}

/** Whether this PayPal account may save ways to pay, and take cards. */
async function checkSaving(client, cards) {
  // It starts a setup nobody finishes, which costs nothing; only PayPal's clear "not allowed" counts
  const urls = { returnUrl: settings.siteAddress, cancelUrl: settings.siteAddress };
  const setups = [["vault_off", () => client.startSetup({ ...urls, language: "en" })]];
  if (cards) setups.push(["cards_refused", () => client.startCardSetup(urls)]);
  for (const [code, start] of setups)
    try {
      await start();
    } catch (error) {
      console.error("PayPal settings:", error.message);
      if (error instanceof PayPalUnclear) throw refusal(502, "paypal_unavailable");
      if (!(error instanceof PayPalRefused)) throw error;
      if (error.status === 403) throw refusal(400, code);
    }
}

/** POST /admin/payments/check: whether PayPal knows these keys and what they may do. Nothing is saved. */
export async function checkPaymentAccount(req, res) {
  const before = await readAccount();
  if (before.version !== req.body.version) throw stale();
  const client = clientOf(wanted(before, req.body));
  if (client && !client.isMock) {
    await askPayPal(() => client.checkKeys());
    await checkSaving(client, req.body.cards);
  }
  res.set("Cache-Control", "no-store").json({ status: "success" });
}

/** The end of an id, for the audit log. */
const tail = (id) => (id ? `…${id.slice(-6)}` : "none");
/** What the audit log keeps: never the secret, and only the end of the client id. */
const changesBetween = (before, after) =>
  [
    ["mode", before.mode, after.mode],
    ["clientId", tail(before.clientId), tail(after.clientId)],
    ["cards", String(before.cards), String(after.cards)],
    ["bankAdded", String(before.bankAdded), String(after.bankAdded)],
    ...COMPANY_FIELDS.map((field) => [
      `company.${field}`,
      before.company?.[field] ?? "none",
      after.company?.[field] ?? "none",
    ]),
    after.clientSecret !== before.clientSecret && ["secret", "hidden", "changed"],
    after.webhookId !== before.webhookId && [
      "webhook",
      tail(before.webhookId),
      tail(after.webhookId),
    ],
  ].filter((change) => change && change[1] !== change[2]);

/** POST /admin/payments: after the password. PayPal is told where to send its messages first. */
export async function savePaymentAccount(req, res) {
  const { version, webhookUrl } = req.body;
  const before = await readAccount();
  if (before.version !== version) throw stale();
  const next = wanted(before, req.body);
  const client = clientOf(next);
  if (client && !client.isMock) {
    await askPayPal(() => client.checkKeys());
    await checkSaving(client, next.cards);
    // Without PayPal's messages a refund or a late payment would never be seen
    if (webhookUrl)
      next.webhookId = await askPayPal(() => client.connectWebhook(webhookUrl), "webhook_refused");
    else if (config.nodeEnv !== "development") throw refusal(400, "webhook_missing");
  }

  let result;
  try {
    result = await asActiveAdmin(req, async (session) => {
      if ((await readAccount(session)).version !== version) throw stale();
      const changes = changesBetween(before, next);
      if (!changes.length) throw new AppError(400, "Nothing to save");
      const moved = next.clientId !== before.clientId || next.mode !== before.mode;
      // Only the account that took a payment can say how it ended
      if (moved && (await Payment.exists({ status: "pending" }).session(session)))
        throw new AppError(409, "A payment is still being confirmed", "payment_pending");
      let last;
      for (const [field, oldValue, newValue] of changes)
        last = await recordAudit({
          actor: req.user,
          action: "payments.updated",
          target: { type: "PaymentSettings" },
          meta: { field, oldValue, newValue, method: "password" },
          session,
        });
      const { clientSecret, ...values } = next;
      const saved = await PaymentSettings.findOneAndUpdate(
        { _id: PAYMENT_SETTINGS_ID, version: { $eq: Number(version) } },
        {
          $set: {
            ...values,
            secret: clientSecret && lockSecret(clientSecret),
            version: version + 1,
          },
        },
        { upsert: version === 0, returnDocument: "after", session, runValidators: true },
      ).lean();
      if (!saved) throw stale();
      return { auditId: last._id, auditedAt: last.createdAt };
    });
  } catch (error) {
    // Two admins saved the first account ever at the same moment
    if (error.code === 11000) throw stale();
    throw error;
  }
  const account = await readAccount();
  usePayments(req.app.locals, account);
  res
    .set("Cache-Control", "no-store")
    .json({ status: "success", ...(await show(account)), ...result });
}
