// The PayPal business account that gets the parents' money: the one a platform admin saved, or else
// the PAYPAL_ variables of the server. Every request that can move or show money reads it first, and
// so does each run of the billing job, so all servers use a change at once.
import { hkdfSync } from "node:crypto";
import PaymentSettings, { PAYMENT_SETTINGS_ID } from "../Models/PaymentSettings.js";
import config from "../config/env.js";
import { createAudioCipher } from "../utils/audioCipher.js";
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

// The secret is never in the database as it is. Its key comes from JWT_SECRET, so a new JWT_SECRET
// means that the secret has to be entered again.
const LABEL = "paypal-client-secret";
const cipher = createAudioCipher(
  Buffer.from(hkdfSync("sha256", config.jwtSecret, "", LABEL, 32)).toString("hex"),
);
export const lockSecret = (secret) =>
  cipher.encrypt(Buffer.from(secret, "utf8"), LABEL).toString("base64");

let told = false;
function unlockSecret(locked) {
  if (!locked) return null;
  try {
    return cipher.decrypt(Buffer.from(locked, "base64"), LABEL).toString("utf8");
  } catch {
    if (!told) console.error("The saved PayPal secret cannot be read: enter it again in Settings");
    told = true;
    return null;
  }
}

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
    clientSecret: unlockSecret(secret),
    company: company ?? null,
    bankAdded: Boolean(bankAdded),
  };
}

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

export async function withPayments(req, _res, next) {
  await refreshPayments(req.app.locals);
  next();
}
