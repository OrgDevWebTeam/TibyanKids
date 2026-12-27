// The PayPal business account that gets the parents' money: the one a platform admin saved, or else
// the PAYPAL_ variables of the server. Every request that can move or show money reads it first, and
// so does each run of the billing job, so all servers use a change at once.
import PaymentSettings, { PAYMENT_SETTINGS_ID } from "../models/PaymentSettings.js";
import config from "../../../shared/settings/env.js";
import { secretBox } from "../../../shared/security/secretBox.js";
import { paypalClientFrom } from "./paypalClient.js";

export const FROM_SERVER = Object.freeze({
  version: 0,
  mode: config.paypalMode,
  clientId: config.paypalClientId ?? null,
  clientSecret: config.paypalClientSecret ?? null,
  webhookId: config.paypalWebhookId ?? null,
  cards: config.paypalCards,
  company: null,
  bankAdded: false,
});

// The secret is never in the database as it is. After a new JWT_SECRET it has to be entered again.
const box = secretBox("paypal-client-secret");
export const lockSecret = box.lock;

/** The account as it is saved now, with its secret: never send it to anyone. */
export async function readAccount(session = null) {
  const saved = await PaymentSettings.findById(PAYMENT_SETTINGS_ID)
    .select("+secret")
    .session(session)
    .lean();
  if (!saved) return FROM_SERVER;
  const { version, mode, clientId, webhookId, cards, secret, company, bankAdded } = saved;
  return {
    version,
    mode,
    clientId,
    webhookId,
    cards,
    clientSecret: box.unlock(secret),
    company: company ?? null,
    bankAdded: Boolean(bankAdded),
  };
}

/** Whether this mode needs PayPal's keys. */
const needsKeys = (mode) => mode === "sandbox" || mode === "live";

/** What the app pays with. null: payments are off, or a key is missing. */
export function clientOf(account) {
  if (needsKeys(account.mode) && !(account.clientId && account.clientSecret)) return null;
  return paypalClientFrom(account);
}

/** Whether a parent can pay with a card, and the public id PayPal's card fields need. */
function cardsOf({ mode, cards, clientId }) {
  if (mode === "mock") return { clientId: null };
  return needsKeys(mode) && cards ? { clientId } : null;
}

let used = FROM_SERVER;
/** The kind of money now: "off", "mock", "sandbox" or "live". */
export const paymentMode = () => used.mode;
/** The company on a new receipt. null: nobody has entered it. */
export const sellerNow = () => (used.company?.name ? { ...used.company } : null);

/** Uses these payment settings from now on. */
export function usePayments(locals, account) {
  used = account;
  locals.paypalClient = clientOf(account);
  locals.cardPayments = cardsOf(account);
}

/** Changes the client only when somebody saved: it keeps its access token between requests. */
export async function refreshPayments(locals) {
  const account = await readAccount();
  // An answer that was overtaken by a newer one changes nothing
  if (account.version > used.version) usePayments(locals, account);
}

/** Reads the newest payment settings before a request. */
export async function withPayments(req, _res, next) {
  await refreshPayments(req.app.locals);
  next();
}
