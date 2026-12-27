// Every email about a session and about a plan, without sending them: each is in English only, with
// every detail and nothing missing. Synthetic names.
import "../helpers/env.js";
import { besidesLogo } from "../helpers/mailLogo.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNT_NOTICES, accountStatusEmail } from "../../src/shared/email/accountEmails.js";
import { receiptEmail } from "../../src/shared/email/billingEmails.js";
import { planNoticeEmail } from "../../src/shared/email/planEmails.js";
import { lessonNoticeEmail } from "../../src/shared/email/lessonEmails.js";
import { LESSON_NOTICES } from "../../src/shared/email/lessonNoticeWords.js";

const url = (language) => `https://app.example.com/${language}/page`;
const at = { startsAt: new Date("2026-12-16T13:00:00Z"), minutes: 45, timeZone: "Asia/Amman" };

const inEnglishOnly = (...parts) => assert.doesNotMatch(parts.join(""), /\p{Script=Arabic}/u);

function complete({ subject, text, html }) {
  assert.match(subject, /^[A-Z]/);
  inEnglishOnly(subject, text, html);
  for (const body of [text, html]) {
    assert.doesNotMatch(body, /undefined|null|NaN|\[object|Invalid/);
    assert.ok(body.includes(url("en")));
  }
  assert.doesNotMatch(besidesLogo(html), /<(?:img|script|link|iframe)\b|url\(/i);
}

describe("the emails about a session", () => {
  for (const [audience, kinds] of Object.entries(LESSON_NOTICES)) {
    for (const kind of Object.keys(kinds)) {
      it(`${audience}: ${kind}`, () => {
        for (const by of ["you", audience === "parent" ? "teacher" : "parent", "team"]) {
          for (const more of [{ group: true }, { group: false }, { group: false, weekly: true }]) {
            for (const topic of ["Surah Al-Fil", null]) {
              complete(lessonNoticeEmail({ ...at, ...more, audience, kind, by, topic, url }));
            }
          }
        }
      });
    }
  }

  it("shows a weekly session by its weekday, and one session by its date", () => {
    const about = { ...at, audience: "parent", kind: "cancelled", by: "you", group: false, url };
    const weekly = lessonNoticeEmail({ ...about, weekly: true }).text;
    assert.match(weekly, /Day: Every Wednesday\n/);
    assert.match(lessonNoticeEmail(about).text, /Day: Wednesday, December 16, 2026\n/);
  });
});

describe("the emails about an account", () => {
  const REASONS = ["shared_login", "security", "broke_rules", "left_the_team", "asked_by_owner"];
  for (const kind of ACCOUNT_NOTICES) {
    it(kind, () => {
      for (const reason of [...REASONS, "other", undefined, null]) {
        for (const supportEmail of [null, "help@example.com"]) {
          const about = { kind, reason, parent: true, supportEmail, url };
          const { subject, text, html } = accountStatusEmail(about);
          assert.match(subject, /^[A-Z]/);
          inEnglishOnly(subject, text, html);
          for (const body of [text, html]) {
            assert.doesNotMatch(body, /undefined|null|\[object/);
            assert.equal(body.includes("help@example.com"), supportEmail !== null);
            assert.equal(body.includes("Reason"), REASONS.includes(reason));
          }
        }
      }
    });
  }
});

describe("the emails about a plan", () => {
  const planNames = { en: "Family", ar: "العائلة" };
  const TYPES = [
    "plan_changed",
    "plan_cancelled",
    "plan_price_changing",
    "renewal_soon",
    "subscription_ended",
    "trial_started",
    "trial_changed",
    "plan_scheduled",
    "parent_cancelled",
    "plan_paused",
    "plan_resumed",
  ];
  for (const type of TYPES) {
    it(type, () => {
      const email = planNoticeEmail({
        type,
        title: { en: "Title", ar: "عنوان" },
        planNames,
        date: at.startsAt,
        amountCents: 1900,
        timeZone: at.timeZone,
        url,
      });
      complete(email);
      assert.match(email.text, /Plan: Family\n.*December 16, 2026/);
    });
  }

  const receipt = {
    planNames,
    receiptNumber: "TK-2026-000001",
    paidAt: at.startsAt,
    renewsAt: at.startsAt,
    paidWith: "Visa",
    amountCents: 1900,
    coupon: null,
    seller: null,
    timeZone: at.timeZone,
    url,
  };
  it("names the plan for every kind of payment, and not in the subject", () => {
    for (const kind of ["start", "upgrade", "switch", "due", "resume", "renewal"]) {
      const email = receiptEmail({ ...receipt, kind });
      complete(email);
      assert.match(email.text, /(?:the|Your) Family plan/, kind);
      assert.doesNotMatch(email.subject, /Family|19/);
    }
  });

  it("only says it was received when the payment changed no plan", () => {
    const email = receiptEmail({ ...receipt, kind: "other", renewsAt: null });
    complete(email);
    assert.match(email.subject, /Payment received/);
    assert.doesNotMatch(email.text, /Renews on/);
  });
});
