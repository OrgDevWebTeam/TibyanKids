import config from "../config/env.js";

/** Emails "sent" in development and tests. Staging and production never use it. */
export const outbox = [];

/** Development only: no email provider exists yet (BE-20), so the code is kept and printed here. */
function send({ to, code, text }) {
  if (config.nodeEnv !== "development") throw new Error("No email provider is configured yet");
  outbox.push({ to, code });
  if (process.env.MAIL_LOG !== "off") {
    // eslint-disable-next-line no-console
    console.log(`[dev mail] to ${to}: ${text} ${code}`);
  }
}

// All mail goes through this object, so a real provider can replace it in one place,
// and tests can replace a single method.
export const mailer = {
  async sendVerificationEmail({ to, code }) {
    send({ to, code, text: "your verification code is" });
  },

  async sendPasswordResetEmail({ to, code }) {
    send({ to, code, text: "your code to set a new password is" });
  },
};
