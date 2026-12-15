// The settings for sending email with Resend (BE-20). Returns the problems found. An empty list means
// the settings are fine. Kept free of imports so it can be tested without the app settings.
// A message never repeats a value: the key is a secret.
export const MAIL_SETTINGS = ["RESEND_API_KEY", "MAIL_FROM"];

export function mailSettingProblems(env) {
  const missing = MAIL_SETTINGS.filter((setting) => !env[setting]);
  // On a laptop no email has to be sent: without both settings the codes are printed instead
  if (env.NODE_ENV === "development" && missing.length === MAIL_SETTINGS.length) return [];

  return missing.map((setting) => ({
    setting,
    message:
      env.NODE_ENV === "development"
        ? `is required when ${MAIL_SETTINGS.find((other) => other !== setting)} is set`
        : "is required in staging and production",
  }));
}
