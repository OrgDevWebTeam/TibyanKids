// The emails with a code (FR-AUTH-001/002), without sending them.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  accountRecoveredEmail,
  emailChangeEmail,
  emailChangedEmail,
  passwordResetEmail,
  staffInviteEmail,
  verificationEmail,
} from "../../src/mail/codeEmails.js";
import { escapeHtml, paragraph } from "../../src/mail/layout.js";

const CASES = [
  ["verify", verificationEmail({ code: "0042", minutes: 10 }), "0042", "10 دقائق", "10 minutes"],
  ["reset", passwordResetEmail({ code: "073910", minutes: 15 }), "073910", "15 دقيقة", "15 min"],
  ["change", emailChangeEmail({ code: "073910", minutes: 15 }), "073910", "15 دقيقة", "15 min"],
];

describe("emails with a code", () => {
  for (const [name, email, code, arabic, english] of CASES) {
    it(`${name}: both languages have the code and how long it works, in HTML and in text`, () => {
      for (const body of [email.html, email.text]) {
        assert.equal(body.split(code).length - 1, 2, "the code once in each language");
        assert.ok(body.includes(arabic));
        assert.ok(body.includes(english));
      }
      assert.match(email.html, /lang="ar" dir="rtl"/);
      assert.match(email.html, /lang="en" dir="ltr"/);
    });

    it(`${name}: a locked phone does not show the code`, () => {
      assert.ok(!email.subject.includes(code));
      // What comes before the visible email: the title and the preview line
      const preview = email.html.slice(0, email.html.indexOf("<table"));
      assert.ok(!preview.includes(code));
    });

    it(`${name}: loads nothing and has no links`, () => {
      assert.doesNotMatch(email.html, /<(?:img|script|link|iframe|a)\b|https?:|url\(/i);
    });
  }

  it("the invitation has the code, the role and its own language's page", () => {
    const email = staffInviteEmail({
      code: "073910",
      hours: 24,
      role: "content_admin",
      url: (language) => `https://app.test/${language}/set-password#email=a%40b.test`,
    });
    for (const body of [email.html, email.text]) {
      assert.equal(body.split("073910").length - 1, 2);
      for (const words of ["24 ساعة", "24 hours", "مسؤول محتوى", "Content Admin"])
        assert.ok(body.includes(words), words);
      for (const language of ["ar", "en"])
        assert.equal(body.split(`/${language}/set-password#email=a%40b.test`).length - 1, 1);
    }
    assert.ok(!email.subject.includes("073910"));
    assert.ok(!email.html.slice(0, email.html.indexOf("<table")).includes("073910"));
    assert.doesNotMatch(email.html, /<(?:img|script|link|iframe)\b|url\(/i);
  });

  it("the email after a recovery has the code and its own language's page", () => {
    const email = accountRecoveredEmail({
      code: "073910",
      minutes: 15,
      url: (language) => `https://app.test/${language}/recover-account#email=a%40b.test`,
    });
    for (const body of [email.html, email.text]) {
      assert.equal(body.split("073910").length - 1, 2);
      for (const words of ["Do not share this code with anyone", "15 minutes"])
        assert.ok(body.includes(words), words);
      for (const language of ["ar", "en"])
        assert.equal(body.split(`/${language}/recover-account#email=a%40b.test`).length - 1, 1);
    }
    assert.ok(!email.html.slice(0, email.html.indexOf("<table")).includes("073910"));
  });

  it("the notice to the old address is in both languages, with no links", () => {
    const email = emailChangedEmail();
    for (const body of [email.html, email.text]) {
      assert.ok(body.includes("تم تغيير بريد حسابك"));
      assert.ok(body.includes("Your account email was changed"));
    }
    assert.doesNotMatch(email.html, /<(?:img|script|link|iframe|a)\b|https?:|url\(/i);
  });

  it("makes typed text safe", () => {
    assert.equal(
      escapeHtml(`<a href="x">Tom & 'Al'</a>`),
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Al&#39;&lt;/a&gt;",
    );
    assert.ok(!paragraph("<script>").includes("<script>"));
  });
});
