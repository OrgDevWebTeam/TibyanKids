import config from "../settings/env.js";
import { settings } from "../settings/platformSettings.js";
import { mailAccount } from "../settings/mailAccount.js";
import { accountStatusEmail } from "./accountEmails.js";
import {
  accountRecoveredEmail,
  adminCodeEmail,
  emailChangeEmail,
  emailChangedEmail,
  passwordResetEmail,
  staffInviteEmail,
  verificationEmail,
} from "./codeEmails.js";
import { paymentFailedEmail, receiptEmail, refundEmail } from "./billingEmails.js";
import { planNoticeEmail } from "./planEmails.js";
import { lessonBookedEmail, lessonNoticeEmail, lessonStartingEmail } from "./lessonEmails.js";
import { newsEmail } from "./newsEmails.js";
import { ADMIN_CODE_MINUTES } from "../security/adminCode.js";
import { EMAIL_CHANGE_MINUTES } from "../security/emailChangeCode.js";
import { countEmail } from "./emailTally.js";
import { INVITE_CODE_HOURS, RESET_CODE_MINUTES } from "../security/resetCode.js";
import { sendWithResend } from "./resend.js";
import { CODE_LIFETIME_MINUTES } from "../security/verificationCode.js";

/** Emails "sent" in development and tests, instead of real ones. */
export const outbox = [];

// Addresses that belong to nobody, kept for examples and tests (RFC 2606). Real email to them
// bounces, and many bounces make mailboxes distrust our domain.
const NOBODYS = /[@.](?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;

/** Whether no email can ever reach this address. */
export const isNobodys = (email) => NOBODYS.test(email);

/**
 * Sends a real email when the Resend key is set. In development, without the key or to an address
 * that belongs to nobody, the email is kept and its code printed here instead.
 * @returns false when real email is on and this one was only kept
 */
async function deliver({ to, code, email, idempotencyKey }) {
  const nobodys = isNobodys(to);
  const account = mailAccount();
  if (account && !nobodys) {
    await sendWithResend({ to, ...email, idempotencyKey }, account);
    return true;
  }
  if (config.nodeEnv !== "development") {
    throw new Error(nobodys ? "This address belongs to nobody" : "No email provider is configured");
  }
  outbox.push({ to, code, email });
  if (process.env.MAIL_LOG !== "off") {
    // eslint-disable-next-line no-console
    console.log(`[dev mail] to ${to}: ${email.subject}${code ? `. Code: ${code}` : ""}`);
  }
  return !account;
}

/** `kind` is one of EMAIL_KINDS, so it is counted. None for what an admin writes. */
async function send({ kind, ...mail }) {
  try {
    const sent = await deliver(mail);
    void countEmail(kind, sent);
    return sent;
  } catch (error) {
    void countEmail(kind, false);
    throw error;
  }
}

// The parent's sessions page in the web app
const sessionsUrl = (language) =>
  new URL(`/${language}/dashboard/sessions`, settings.siteAddress).href;

const teacherSessionsUrl = (language) =>
  new URL(`/${language}/teacher/sessions`, settings.siteAddress).href;

const subscriptionUrl = (language) =>
  new URL(`/${language}/dashboard/subscription`, settings.siteAddress).href;

const signInUrl = (language) => new URL(`/${language}/sign-in`, settings.siteAddress).href;

// The token is after the "#" too
const stopNewsUrl = (token) => (language) =>
  new URL(`/${language}/stop-news#${token}`, settings.siteAddress).href;

// Where a new staff member, or a parent whose account was recovered, types their code. The email is
// after the "#", which a browser never sends, so it is in no log of addresses.
const codeUrl = (page, email) => (language) =>
  new URL(`/${language}/${page}#email=${encodeURIComponent(email)}`, settings.siteAddress).href;

// All mail goes through this object, so the provider is in one place, and tests can replace a
// single method. The code is in the text only, never in the subject: a phone shows that when locked.
export const mailer = {
  async sendVerificationEmail({ to, code }) {
    await send({
      kind: "verification",
      to,
      code,
      email: verificationEmail({ code, minutes: CODE_LIFETIME_MINUTES }),
    });
  },

  async sendPasswordResetEmail({ to, code }) {
    await send({
      kind: "password_reset",
      to,
      code,
      email: passwordResetEmail({ code, minutes: RESET_CODE_MINUTES }),
    });
  },

  /** The code for a new staff member's first password (adminUserController). */
  async sendStaffInviteEmail({ to, code, role }) {
    await send({
      kind: "staff_invite",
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
      kind: "account_recovered",
      to,
      code,
      email: accountRecoveredEmail({
        code,
        minutes: RESET_CODE_MINUTES,
        url: codeUrl("recover-account", to),
      }),
    });
  },

  /** The second step of an admin's sign-in, or (`check`) the proof that these codes arrive. */
  async sendAdminCodeEmail({ to, code, check = false }) {
    return await send({
      kind: "admin_code",
      to,
      code,
      email: adminCodeEmail({ code, minutes: ADMIN_CODE_MINUTES, check }),
    });
  },

  /**
   * Whether Resend sends with this key and from this address. It goes to Resend's own test address,
   * so nobody gets it.
   */
  async tryMailAccount(account) {
    await sendWithResend(
      {
        to: "delivered@resend.dev",
        subject: "Tibyan Kids: email settings",
        text: "This email checks the email settings.",
      },
      account,
    );
  },

  /** To the new address, to prove the parent owns it. */
  async sendEmailChangeCode({ to, code }) {
    await send({
      kind: "email_change",
      to,
      code,
      email: emailChangeEmail({ code, minutes: EMAIL_CHANGE_MINUTES }),
    });
  },

  /** To the old address, once the email has changed. */
  async sendEmailChangedNotice({ to }) {
    await send({ kind: "email_change", to, email: emailChangedEmail() });
  },

  /** Suspended, deactivated, open again or deleted, once for each `key`. As accountStatusEmail takes it. */
  async sendAccountStatusEmail({ to, key, ...notice }) {
    return await send({
      kind: "account_status",
      to,
      email: accountStatusEmail({ ...notice, url: signInUrl }),
      idempotencyKey: `account-${notice.kind}/${key}`,
    });
  },

  /** What an admin wrote: product news, only to someone who has it on, or a message. `token` is what turns it off (features/admin/services/stopToken.js). */
  async sendNewsEmail({ to, key, token, news }) {
    return await send({
      to,
      email: newsEmail({
        ...news,
        timeZone: settings.timeZone,
        plansUrl: subscriptionUrl,
        stopUrl: stopNewsUrl(token),
      }),
      idempotencyKey: `news/${key}`,
    });
  },

  /** Once for each booking, even if it is asked twice. `lesson` is what lessonBookedEmail takes. */
  async sendLessonBookedEmail({ to, bookingId, ...lesson }) {
    await send({
      kind: "lesson_booked",
      to,
      email: lessonBookedEmail({ ...lesson, sessionsUrl }),
      idempotencyKey: `lesson-booked/${bookingId}`,
    });
  },

  /**
   * Any other news about a lesson, once for each `key`. A teacher's button opens the app and not
   * Google Meet: Join there writes down that they came. `lesson` is as lessonNoticeEmail takes it.
   */
  async sendLessonNoticeEmail({ to, key, ...lesson }) {
    const { audience, kind } = lesson;
    await send({
      kind: "lesson_notice",
      to,
      email: lessonNoticeEmail({
        ...lesson,
        url: audience === "teacher" ? teacherSessionsUrl : sessionsUrl,
      }),
      idempotencyKey: `lesson-${kind}/${audience}/${key}`,
    });
  },

  /** Once for each payment. `receipt` is what receiptEmail takes. */
  async sendReceiptEmail({ to, paymentId, ...receipt }) {
    await send({
      kind: "receipt",
      to,
      email: receiptEmail({ ...receipt, url: subscriptionUrl }),
      idempotencyKey: `receipt/${paymentId}`,
    });
  },

  /** Once for each refund. `refund` is what refundEmail takes. */
  async sendRefundEmail({ to, refundKey, ...refund }) {
    await send({
      kind: "refund",
      to,
      email: refundEmail({ ...refund, url: subscriptionUrl }),
      idempotencyKey: `refund/${refundKey}`,
    });
  },

  /** Once for each payment that failed. */
  async sendPaymentFailedEmail({ to, paymentId, ...notice }) {
    await send({
      kind: "payment_failed",
      to,
      email: paymentFailedEmail({ ...notice, url: subscriptionUrl }),
      idempotencyKey: `payment-failed/${paymentId}`,
    });
  },

  /** Once for each change of a plan or its price. `notice` is what planNoticeEmail takes. */
  async sendPlanNoticeEmail({ to, noticeKey, ...notice }) {
    await send({
      kind: "plan_notice",
      to,
      email: planNoticeEmail({ ...notice, url: subscriptionUrl }),
      idempotencyKey: `plan-notice/${noticeKey}`,
    });
  },

  /** Once for each reminder, even if two servers send it. `lesson` is as lessonStartingEmail takes it. */
  async sendLessonStartingEmail({ to, reminderKey, ...lesson }) {
    await send({
      kind: "lesson_starting",
      to,
      email: lessonStartingEmail({ ...lesson, sessionsUrl }),
      idempotencyKey: `lesson-starting/${reminderKey}`,
    });
  },
};
