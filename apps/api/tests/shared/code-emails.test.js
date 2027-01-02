// The emails with a code (FR-AUTH-001/002), without sending them.
import "../helpers/env.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  accountRecoveredEmail,
  adminCodeEmail,
  emailChangeEmail,
  emailChangedEmail,
  passwordResetEmail,
  staffInviteEmail,
  verificationEmail,
} from "../../src/shared/email/codeEmails.js";
import { escapeHtml, paragraph } from "../../src/shared/email/layout.js";
import { settings } from "../../src/shared/settings/platformSettings.js";
import { besidesLogo } from "../helpers/mailLogo.js";

const CASES = [
  ["verify", verificationEmail({ code: "0042", minutes: 10 }), "0042", "10 minutes"],
  ["change", emailChangeEmail({ code: "073910", minutes: 15 }), "073910", "15 minutes"],
  ["reset", passwordResetEmail({ code: "073910", minutes: 15 }), "073910", "15 minutes"],
];

const inEnglishOnly = ({ subject, html, text }) => {
  assert.doesNotMatch(`${subject}${html}${text}`, /\p{Script=Arabic}/u);
  assert.doesNotMatch(html, /lang="ar"|dir="rtl"/);
  assert.match(html, /<img src="cid:tibyan-kids-logo"[^>]* alt="Tibyan Kids"/);
};

describe("emails with a code", () => {
  for (const [name, email, code, lasts] of CASES) {
    it(`${name}: has the code once and how long it works, in English only`, () => {
      for (const body of [email.html, email.text]) {
        assert.equal(body.split(code).length - 1, 1);
        assert.ok(body.includes(lasts));
      }
      inEnglishOnly(email);
    });
  }

  for (const [name, email, code] of CASES) {
    it(`${name}: a locked phone does not show the code`, () => {
      assert.ok(!email.subject.includes(code));
      // What comes before the visible email: the title and the preview line
      const preview = email.html.slice(0, email.html.indexOf("<table"));
      assert.ok(!preview.includes(code));
    });

    it(`${name}: loads nothing and has no links`, () => {
      assert.doesNotMatch(
        besidesLogo(email.html),
        /<(?:img|script|link|iframe|a)\b|https?:|url\(/i,
      );
    });
  }

  it("each has the time in its subject, in the platform's time zone", (t) => {
    const { timeZone } = settings;
    t.after(() => Object.assign(settings, { timeZone }));
    settings.timeZone = "Asia/Amman";
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-30T09:05:07Z") });
    const code = "073910";
    const url = () => "https://app.test";
    const subjects = () =>
      [
        verificationEmail({ code: "0042", minutes: 10 }),
        passwordResetEmail({ code, minutes: 15 }),
        adminCodeEmail({ code, minutes: 10 }),
        staffInviteEmail({ code, hours: 24, role: "teacher", url }),
        accountRecoveredEmail({ code, minutes: 15, url }),
        emailChangeEmail({ code, minutes: 15 }),
      ].map(({ subject }) => subject);

    const first = subjects();
    assert.deepEqual(
      first,
      [
        "Verify your email address",
        "Reset your password",
        "Your sign-in code",
        "Welcome to the Tibyan Kids team",
        "Your account has been recovered",
        "Confirm your new email address",
      ].map((title) => `${title} - sent at 12:05:07 PM (Jordan Time)`),
    );
    t.mock.timers.tick(30_000);
    for (const [i, subject] of subjects().entries()) assert.notEqual(subject, first[i]);
  });

  it("the invitation has the code, the role and the English page", () => {
    const email = staffInviteEmail({
      code: "073910",
      hours: 24,
      role: "content_admin",
      url: (language) => `https://app.test/${language}/set-password#email=a%40b.test`,
    });
    for (const body of [email.html, email.text]) {
      assert.equal(body.split("073910").length - 1, 1);
      for (const words of ["24 hours", "Content Admin"]) assert.ok(body.includes(words), words);
      assert.equal(body.split("/en/set-password#email=a%40b.test").length - 1, 1);
    }
    inEnglishOnly(email);
    assert.ok(!email.subject.includes("073910"));
    assert.ok(!email.html.slice(0, email.html.indexOf("<table")).includes("073910"));
    assert.doesNotMatch(besidesLogo(email.html), /<(?:img|script|link|iframe)\b|url\(/i);
  });

  it("the email after a recovery has the code and the English page", () => {
    const email = accountRecoveredEmail({
      code: "073910",
      minutes: 15,
      url: (language) => `https://app.test/${language}/recover-account#email=a%40b.test`,
    });
    for (const body of [email.html, email.text]) {
      assert.equal(body.split("073910").length - 1, 1);
      for (const words of ["do not share this code with anyone", "15 minutes"])
        assert.ok(body.includes(words), words);
      assert.equal(body.split("/en/recover-account#email=a%40b.test").length - 1, 1);
    }
    inEnglishOnly(email);
    assert.ok(!email.html.slice(0, email.html.indexOf("<table")).includes("073910"));
  });

  it("the notice to the old address has no links", () => {
    const email = emailChangedEmail();
    for (const body of [email.html, email.text])
      assert.ok(body.includes("Your email address has been changed"));
    inEnglishOnly(email);
    assert.doesNotMatch(besidesLogo(email.html), /<(?:img|script|link|iframe|a)\b|https?:|url\(/i);
  });

  it("makes typed text safe", () => {
    assert.equal(
      escapeHtml(`<a href="x">Tom & 'Al'</a>`),
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Al&#39;&lt;/a&gt;",
    );
    assert.ok(!paragraph("<script>").includes("<script>"));
  });
});
