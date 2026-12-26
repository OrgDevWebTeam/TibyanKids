// The settings for payments with PayPal. Returns the problems found. An empty list means the
// settings are fine. Kept free of imports so it can be tested without the app settings.
// A message never repeats a value: the secret is a secret.
export const PAYPAL_SETTINGS = ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID"];

/**
 * The kinds of money a server may use. Never pretend money outside development, and no real money on a
 * laptop, which PayPal cannot send its messages to. Staging has real money too, for the last tests before
 * the launch: a platform admin turns it on (docs/contracts/admin-payments.md).
 */
export const modesFor = (nodeEnv) =>
  ({ production: ["off", "live"], staging: ["off", "sandbox", "live"] })[nodeEnv] ?? [
    "off",
    "mock",
    "sandbox",
  ];

export function paypalSettingProblems(env) {
  const problems = [];
  const mode = env.PAYPAL_MODE;

  if (mode === "mock" && env.NODE_ENV !== "development") {
    problems.push({ setting: "PAYPAL_MODE", message: "must not be mock outside development" });
  }
  if (mode === "live" && env.NODE_ENV === "development") {
    problems.push({ setting: "PAYPAL_MODE", message: "must not be live in development" });
  }
  if (mode === "sandbox" && env.NODE_ENV === "production") {
    problems.push({ setting: "PAYPAL_MODE", message: "must not be sandbox in production" });
  }
  if (mode === "sandbox" || mode === "live") {
    for (const setting of PAYPAL_SETTINGS) {
      // PayPal cannot send its messages to a laptop, so they are optional there
      if (setting === "PAYPAL_WEBHOOK_ID" && env.NODE_ENV === "development") continue;
      if (!env[setting])
        problems.push({ setting, message: `is required when PAYPAL_MODE is ${mode}` });
    }
  }
  return problems;
}
