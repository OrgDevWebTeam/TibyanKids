// What the platform sends email with: the Resend account a platform admin saved, or else
// RESEND_API_KEY and MAIL_FROM of the server. platformSettings.js keeps it up to date.
import config from "./env.js";
import { secretBox } from "../security/secretBox.js";

const box = secretBox("resend-api-key");
export const lockMailKey = box.lock;

const FROM_SERVER = config.resendApiKey
  ? Object.freeze({ apiKey: config.resendApiKey, from: config.mailFrom })
  : null;

/** As it is saved: `{ apiKey, from, source }`. `apiKey` is null when it cannot be read. */
export function readMailAccount(saved) {
  if (saved) return { apiKey: box.unlock(saved.key), from: saved.from, source: "saved" };
  if (FROM_SERVER) return { ...FROM_SERVER, source: "server" };
  return { apiKey: null, from: null, source: "none" };
}

let used = FROM_SERVER;
let known;

/** Uses the email account saved in Settings from now on. */
export function useMailAccount(saved) {
  // Asked for in every request, so the key is unlocked only when something changed
  const mark = saved ? `${saved.from} ${saved.key}` : "";
  if (mark === known) return;
  known = mark;
  const { apiKey, from } = readMailAccount(saved);
  used = apiKey ? { apiKey, from } : null;
}

/** `{ apiKey, from }`, or null: no email leaves the server. */
export const mailAccount = () => used;
