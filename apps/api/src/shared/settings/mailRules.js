// The problems of the Resend settings (BE-20), empty when fine. A message never repeats a value.
const MAIL_SETTINGS = ["RESEND_API_KEY", "MAIL_FROM"];

/** What is missing in the server's email settings. */
export function mailSettingProblems(env) {
  const missing = MAIL_SETTINGS.filter((setting) => !env[setting]);
  // Without both, a platform admin enters them in Settings. Until then no email leaves the server
  if (missing.length === MAIL_SETTINGS.length) return [];

  return missing.map((setting) => ({
    setting,
    message: `is required when ${MAIL_SETTINGS.find((other) => other !== setting)} is set`,
  }));
}
