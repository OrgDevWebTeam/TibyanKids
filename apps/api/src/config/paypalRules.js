// The settings for payments with PayPal. Returns the problems found. An empty list means the
// settings are fine. Kept free of imports so it can be tested without the app settings.
// A message never repeats a value: the secret is a secret.
export const PAYPAL_SETTINGS = ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID"];

/** The kinds of money a server may use: real money only in production, and never pretend money there. */
export const modesFor = (nodeEnv) =>
  ({ production: ["off", "live"], staging: ["off", "sandbox"] })[nodeEnv] ?? [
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
  // Real money only from production, and never pretend money there
  if (mode === "live" && env.NODE_ENV !== "production") {
    problems.push({ setting: "PAYPAL_MODE", message: "must not be live outside production" });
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
