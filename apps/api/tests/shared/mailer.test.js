// Sending email with Resend (BE-20). `fetch` is replaced in every test, so nothing is sent.
// The key and the addresses are made up.
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { sendWithResend } from "../../src/shared/email/resend.js";

// Before the mailer is loaded: shared/settings/env.js reads the settings when it is imported
process.env.NODE_ENV = "development";
process.env.DATABASE = "mongodb://x:<PASSWORD>@localhost/x";
process.env.DATABASE_PASSWORD = "x";
process.env.JWT_SECRET = "x".repeat(32);
process.env.MAIL_LOG = "off";
process.env.RESEND_API_KEY = "re_synthetic";
process.env.MAIL_FROM = "sender@our-domain.io";
const { mailer, outbox } = await import("../../src/shared/email/mailer.js");

const PARENT = "parent@family-domain.io";
const settings = { apiKey: "re_synthetic", from: "sender@our-domain.io" };
const email = { to: PARENT, subject: "Hello", text: "Code 1234" };

let answer;
let sent;
beforeEach(() => {
  outbox.length = 0;
  answer = async () => Response.json({ id: "email-1" });
  sent = mock.method(globalThis, "fetch", (...args) => answer(...args));
});
afterEach(() => mock.restoreAll());

const request = () => {
  const [url, { method, headers, body }] = sent.mock.calls[0].arguments;
  return { url, method, headers, body: JSON.parse(body) };
};

/** The error of an email that fails. It must say nothing private. */
async function failure(options = settings) {
  const error = await sendWithResend(email, options).then(
    () => assert.fail("it should fail"),
    (e) => e,
  );
  assert.doesNotMatch(`${error.stack} ${error.cause}`, /parent@|family-domain|1234|re_synthetic/);
  return error.message;
}

describe("sending with Resend (BE-20)", () => {
  it("sends the email from our address, with the key in the header only", async () => {
    await sendWithResend({ ...email, idempotencyKey: "lesson-1" }, settings);
    const { url, method, headers, body } = request();
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(method, "POST");
    assert.equal(headers.authorization, "Bearer re_synthetic");
    assert.equal(headers["idempotency-key"], "lesson-1");
    assert.deepEqual(body, {
      from: "Tibyan Kids <sender@our-domain.io>",
      to: [PARENT],
      subject: "Hello",
      text: "Code 1234",
    });
  });

  it("carries the logo inside an email that shows it", async () => {
    await sendWithResend({ ...email, html: '<img src="cid:tibyan-kids-logo">' }, settings);
    const [logo, ...others] = request().body.attachments;
    assert.equal(others.length, 0);
    assert.equal(logo.content_id, "tibyan-kids-logo");
    // A PNG
    assert.equal(Buffer.from(logo.content, "base64").subarray(1, 4).toString(), "PNG");
  });

  it("says why Resend refused, without its sentence", async () => {
    answer = async () =>
      Response.json({ name: "validation_error", message: `Invalid: ${PARENT}` }, { status: 422 });
    assert.equal(await failure(), "Resend refused the email: 422, validation_error");

    answer = async () => Response.json({ name: `Bad ${PARENT}` }, { status: 400 });
    assert.equal(await failure(), "Resend refused the email: 400, no reason given");

    answer = async () => new Response("<html>Bad gateway</html>", { status: 502 });
    assert.equal(await failure(), "Resend refused the email: 502, no reason given");
  });

  it("says whether it can work later: not when the email itself is refused", async () => {
    const later = () => sendWithResend(email, settings).catch((error) => error.tryLater);
    for (const [status, expected] of [
      [400, false],
      [422, false],
      [401, true],
      [429, true],
      [503, true],
    ]) {
      answer = async () => new Response("", { status });
      assert.equal(await later(), expected, String(status));
    }
    answer = async () => {
      throw new TypeError("fetch failed");
    };
    assert.equal(await later(), true);
  });

  it("sends product news once for each reader, with no header that points to localhost", async () => {
    await mailer.sendNewsEmail({
      to: PARENT,
      key: "1/2",
      token: "the-token",
      news: { subject: "New", body: "Hello", link: null },
    });
    const { headers, body } = request();
    assert.equal(headers["idempotency-key"], "news/1/2");
    assert.equal(body.headers, undefined);
    assert.match(body.text, /\/en\/stop-news#the-token/);
  });

  it("gives up when Resend cannot be reached or is too slow", async () => {
    answer = async () => {
      throw new TypeError(`fetch failed for ${PARENT}`);
    };
    assert.equal(await failure(), "Resend could not be reached");

    answer = (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        // Keeps the test running: the timer of AbortSignal.timeout does not
        const alive = setTimeout(() => {}, 5000);
        signal.addEventListener("abort", () => {
          clearTimeout(alive);
          reject(signal.reason);
        });
      });
    assert.equal(await failure({ ...settings, timeoutMs: 20 }), "Resend took too long");
  });
});

describe("the mailer with a key", () => {
  it("sends both codes for real, never in the subject", async () => {
    await mailer.sendVerificationEmail({ to: PARENT, code: "4821" });
    await mailer.sendPasswordResetEmail({ to: PARENT, code: "739104" });
    const bodies = sent.mock.calls.map((call) => JSON.parse(call.arguments[1].body));
    assert.deepEqual(
      bodies.map((body) => body.to),
      [[PARENT], [PARENT]],
    );
    // The time each code works is the one the API really uses
    assert.match(bodies[0].text, /4821[^]*10 minutes/);
    assert.match(bodies[1].text, /739104[^]*15 minutes/);
    assert.match(bodies[0].html, /4821/);
    assert.match(bodies[1].html, /739104/);
    // Its only digits are the time it was sent
    for (const { subject } of bodies)
      assert.doesNotMatch(subject.replace(/ - sent at \d{1,2}:\d\d:\d\d [AP]M \(.+\)$/, ""), /\d/);
    assert.equal(outbox.length, 0);
  });

  it("never sends to an address that belongs to nobody", async () => {
    const nobodys = ["a@example.com", "a@mail.example.org", "a@school.test", "a@x.INVALID"];
    for (const to of nobodys) await mailer.sendVerificationEmail({ to, code: "4821" });
    assert.equal(sent.mock.callCount(), 0);
    assert.deepEqual(
      outbox.map((mail) => mail.to),
      nobodys,
    );

    // Real domains that only look like them
    for (const to of ["a@myexample.com", "a@contest.io", "a@test.io"]) {
      await mailer.sendVerificationEmail({ to, code: "4821" });
    }
    assert.equal(sent.mock.callCount(), 3);
  });

  it("sends the email of a booking once, with a link to the parent's sessions", async () => {
    await mailer.sendLessonBookedEmail({
      to: PARENT,
      bookingId: "booking-1",
      teacherName: "Maryam",
      startsAt: new Date("2026-12-16T13:00:00Z"),
      minutes: 30,
      topic: null,
      timeZone: "Asia/Amman",
      cancelMinutes: 15,
    });
    const { headers, body } = request();
    assert.equal(headers["idempotency-key"], "lesson-booked/booking-1");
    assert.ok(body.html.includes('href="http://localhost:5173/en/dashboard/sessions"'));
  });

  it("tells the caller when the email was not sent", async () => {
    answer = async () => Response.json({ name: "rate_limit_exceeded" }, { status: 429 });
    await assert.rejects(
      mailer.sendVerificationEmail({ to: PARENT, code: "4821" }),
      /429, rate_limit_exceeded/,
    );
  });
});
