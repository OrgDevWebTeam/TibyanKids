import config from "../config/env.js";

/** Emails "sent" in development and tests. Staging and production never use it. */
export const outbox = [];

// All mail goes through this object, so a real provider can replace it in one place,
// and tests can replace a single method.
export const mailer = {
  async sendVerificationEmail({ to, code }) {
    if (config.nodeEnv === "development") {
      outbox.push({ to, code });
      if (process.env.MAIL_LOG !== "off") {
        // Development only: no email provider exists yet (BE-20), so the code is printed here.
        // eslint-disable-next-line no-console
        console.log(`[dev mail] to ${to}: your verification code is ${code}`);
      }
      return;
    }
    throw new Error("No email provider is configured yet");
  },
};
