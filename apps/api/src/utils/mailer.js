import config from "../config/env.js";
import {
  accountRecoveredEmail,
  emailChangeEmail,
  emailChangedEmail,
  passwordResetEmail,
  staffInviteEmail,
  verificationEmail,
} from "../mail/codeEmails.js";
import {
  paymentFailedEmail,
  planNoticeEmail,
  receiptEmail,
  refundEmail,
} from "../mail/billingEmails.js";
import { lessonBookedEmail, lessonStartingEmail } from "../mail/lessonEmails.js";
import { EMAIL_CHANGE_MINUTES } from "./emailChangeCode.js";
import { INVITE_CODE_HOURS, RESET_CODE_MINUTES } from "./resetCode.js";
import { sendWithResend } from "./resend.js";
import { CODE_LIFETIME_MINUTES } from "./verificationCode.js";

/** Emails "sent" in development and tests, instead of real ones. */
export const outbox = [];

// Addresses that belong to nobody, kept for examples and tests (RFC 2606). Real email to them
// bounces, and many bounces make mailboxes distrust our domain.
const NOBODYS = /[@.](?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;

/**
 * Sends a real email when the Resend key is set. In development, without the key or to an address
 * that belongs to nobody, the email is kept and its code printed here instead.
 */
async function send({ to, code, email, idempotencyKey }) {
  const nobodys = NOBODYS.test(to);
  if (config.resendApiKey && !nobodys) {
    await sendWithResend(
      { to, ...email, idempotencyKey },
      { apiKey: config.resendApiKey, from: config.mailFrom },
    );
    return;
  }
  if (config.nodeEnv !== "development") {
    throw new Error(nobodys ? "This address belongs to nobody" : "No email provider is configured");
  }
  outbox.push({ to, code, email });
  if (process.env.MAIL_LOG !== "off") {
    // eslint-disable-next-line no-console
    console.log(`[dev mail] to ${to}: ${email.subject}${code ? `. Code: ${code}` : ""}`);
  }
}

// The parent's sessions page in the web app
const sessionsUrl = (language) =>
  new URL(`/${language}/dashboard/sessions`, config.clientOrigin).href;

const subscriptionUrl = (language) =>
  new URL(`/${language}/dashboard/subscription`, config.clientOrigin).href;

// Where a new staff member, or a parent whose account was recovered, types their code. The email is
// after the "#", which a browser never sends, so it is in no log of addresses.
const codeUrl = (page, email) => (language) =>
  new URL(`/${language}/${page}#email=${encodeURIComponent(email)}`, config.clientOrigin).href;

// All mail goes through this object, so the provider is in one place, and tests can replace a
// single method. The code is in the text only, never in the subject: a phone shows that when locked.
export const mailer = {
  async sendVerificationEmail({ to, code }) {
    await send({
      to,
      code,
      email: verificationEmail({ code, minutes: CODE_LIFETIME_MINUTES }),
    });
  },

  async sendPasswordResetEmail({ to, code }) {
    await send({
      to,
      code,
      email: passwordResetEmail({ code, minutes: RESET_CODE_MINUTES }),
    });
  },

  /** The code for a new staff member's first password (adminUserController). */
  async sendStaffInviteEmail({ to, code, role }) {
    await send({
      to,
      code,
      email: staffInviteEmail({
        code,
        hours: INVITE_CODE_HOURS,
        role,
        url: codeUrl("set-password", to),
      }),
    });
  },

  /** After a recovery: the code with which the parent chooses a password and gets in again. */
  async sendAccountRecoveredEmail({ to, code }) {
    await send({
      to,
      code,
      email: accountRecoveredEmail({
        code,
        minutes: RESET_CODE_MINUTES,
        url: codeUrl("recover-account", to),
      }),
    });
  },

  /** To the new address, to prove the parent owns it. */
  async sendEmailChangeCode({ to, code }) {
    await send({
      to,
      code,
      email: emailChangeEmail({ code, minutes: EMAIL_CHANGE_MINUTES }),
    });
  },

  /** To the old address, once the email has changed. */
  async sendEmailChangedNotice({ to }) {
    await send({ to, email: emailChangedEmail() });
  },

  /** Once for each booking, even if it is asked twice. `lesson` is what lessonBookedEmail takes. */
  async sendLessonBookedEmail({ to, bookingId, ...lesson }) {
    await send({
      to,
      email: lessonBookedEmail({ ...lesson, sessionsUrl }),
      idempotencyKey: `lesson-booked/${bookingId}`,
    });
  },

  /** Once for each payment. `receipt` is what receiptEmail takes. */
  async sendReceiptEmail({ to, paymentId, ...receipt }) {
    await send({
      to,
      email: receiptEmail({ ...receipt, url: subscriptionUrl }),
      idempotencyKey: `receipt/${paymentId}`,
    });
  },

  /** Once for each refund. `refund` is what refundEmail takes. */
  async sendRefundEmail({ to, refundKey, ...refund }) {
    await send({
      to,
      email: refundEmail({ ...refund, url: subscriptionUrl }),
      idempotencyKey: `refund/${refundKey}`,
    });
  },

  /** Once for each payment that failed. */
  async sendPaymentFailedEmail({ to, paymentId, ...notice }) {
    await send({
      to,
      email: paymentFailedEmail({ ...notice, url: subscriptionUrl }),
      idempotencyKey: `payment-failed/${paymentId}`,
    });
  },

  /** Once for each change of a plan or its price. `notice` is what planNoticeEmail takes. */
  async sendPlanNoticeEmail({ to, noticeKey, ...notice }) {
    await send({
      to,
      email: planNoticeEmail({ ...notice, url: subscriptionUrl }),
      idempotencyKey: `plan-notice/${noticeKey}`,
    });
  },

  /** Once for each reminder, even if two servers send it. `lesson` is as lessonStartingEmail takes it. */
  async sendLessonStartingEmail({ to, reminderKey, ...lesson }) {
    await send({
      to,
      email: lessonStartingEmail({ ...lesson, sessionsUrl }),
      idempotencyKey: `lesson-starting/${reminderKey}`,
    });
  },
};
