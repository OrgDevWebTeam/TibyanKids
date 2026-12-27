// Sends one email with Resend (BE-20), the only place that talks to it.
// An error here never repeats the address, the text or the key: callers write its message to the log.
import { picturesOf } from "../mail/logo.js";

const ENDPOINT = "https://api.resend.com/emails";

// Registration waits for this email, so a slow provider must not hold it for long
const TIMEOUT_MS = 8000;

// A word such as "validation_error". Resend's own sentence is left out: it can hold the address.
const reasonIn = (body) => /^[a-z_]{1,60}$/.exec(body?.name ?? "")?.[0] ?? "no reason given";

/**
 * @param email `to`, `subject`, `text`, and `html` when there is one. `idempotencyKey`, when given,
 *   makes Resend send the email once, even if it is asked twice within 24 hours.
 * @param settings the API key and the address it is sent from
 * @throws an error with `tryLater`: true when the problem is not this email, so it can work later
 */
export async function sendWithResend(
  { to, subject, text, html, headers, idempotencyKey },
  { apiKey, from, timeoutMs = TIMEOUT_MS },
) {
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: `Tibyan Kids <${from}>`,
        to: [to],
        subject,
        text,
        html,
        headers,
        attachments: picturesOf(html),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw Object.assign(
      new Error(
        error.name === "TimeoutError" ? "Resend took too long" : "Resend could not be reached",
      ),
      { tryLater: true },
    );
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw Object.assign(
      new Error(`Resend refused the email: ${res.status}, ${reasonIn(body)}`),
      // 400 and 422 are about the email itself. The others are the key, the limits or Resend
      { status: res.status, tryLater: res.status !== 400 && res.status !== 422 },
    );
  }
}
