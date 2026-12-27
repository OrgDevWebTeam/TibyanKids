// A parent changes the email of a verified account with a code sent to the new address.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import User from "../../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";

// Loaded after the test helper, because the mailer reads the settings the helper sets.
const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");

const PASSWORD = "Password123!";
let counter = 0;
const newAddress = () => {
  counter += 1;
  return `moved${counter}@test.com`;
};

const post = (path, who, body) =>
  api(`/families/me/email${path}`, { method: "POST", token: who.token, body });
const start = (who, email, password = PASSWORD) => post("", who, { email, password });
const confirm = (who, code) => post("/confirm", who, { code });
const lastCode = (email) => outbox.findLast((m) => m.to === email && m.code)?.code;
const wrong = (code) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
const emailOf = async (who) => (await User.findById(who.userId)).email;
const answer = (res) => [res.status, res.json.error];
const login = (email) =>
  api("/auth/login", { method: "POST", body: { email, password: PASSWORD } });

describe("changing a verified email", () => {
  before(async () => {
    await startTestApp();
    await User.init();
  });
  after(stopTestApp);

  it("changes only once the code from the new address is typed", async () => {
    const p = await registerParent();
    const email = newAddress();
    assert.equal((await start(p, ` ${email.toUpperCase()} `)).status, 200);
    assert.equal(await emailOf(p), p.email);
    assert.equal((await login(email)).status, 401);

    const code = lastCode(email);
    assert.match(code, /^\d{6}$/);
    const res = await confirm(p, code);
    assert.deepEqual([res.status, res.json.email], [200, email]);

    assert.equal((await login(email)).status, 200);
    assert.equal((await login(p.email)).status, 401);
    // Still signed in, and the settings show it
    const { account } = (await api("/families/me", { token: p.token })).json;
    assert.deepEqual([account.email, account.emailVerified], [email, true]);
    assert.match(outbox.findLast((m) => m.to === p.email).email.subject, /has been changed/);
    // A code works once
    assert.deepEqual(answer(await confirm(p, code)), [400, "code_expired"]);

    const events = await AuditEvent.find({ action: "account.email_changed", actorId: p.userId });
    assert.equal(events.length, 1);
    const text = JSON.stringify(events);
    assert.ok(!text.includes(email) && !text.includes(p.email));
  });

  it("asks for the password before anything is sent", async () => {
    const p = await registerParent();
    const email = newAddress();
    assert.deepEqual(answer(await start(p, email, "Not#Mine1")), [403, "wrong_password"]);
    assert.equal(lastCode(email), undefined);
    assert.deepEqual(answer(await confirm(p, "123456")), [400, "code_expired"]);
  });

  it("refuses the same email, a taken one and bad bodies", async () => {
    const p = await registerParent();
    const other = await registerParent();
    assert.deepEqual(answer(await start(p, p.email)), [400, "same_email"]);
    assert.deepEqual(answer(await start(p, other.email.toUpperCase())), [409, "email_taken"]);
    const email = newAddress();
    for (const body of [
      {},
      { email },
      { email: "nope", password: PASSWORD },
      { email: { $ne: "" }, password: PASSWORD },
      { email, password: PASSWORD, name: "x" },
    ]) {
      assert.equal((await post("", p, body)).status, 400, JSON.stringify(body));
    }
    for (const code of ["12345", "12345a", 123456, { $ne: "" }]) {
      assert.equal((await confirm(p, code)).status, 400);
    }
  });

  it("refuses an address another account took while the code was on its way", async () => {
    const p = await registerParent();
    const email = newAddress();
    await start(p, email);
    const code = lastCode(email);
    const body = { name: "Other", email, password: PASSWORD, policyVersion: "v1" };
    assert.equal((await api("/auth/register", { method: "POST", body })).status, 201);
    assert.deepEqual(answer(await confirm(p, code)), [409, "email_taken"]);
    assert.equal(await emailOf(p), p.email);
  });

  it("stops after 5 wrong codes, also sent together, until a new one is asked for", async () => {
    const p = await registerParent();
    const email = newAddress();
    await start(p, email);
    const code = lastCode(email);
    const first = await confirm(p, wrong(code));
    assert.deepEqual([...answer(first), first.json.attemptsLeft], [400, "wrong_code", 4]);
    await Promise.all(Array.from({ length: 6 }, () => confirm(p, wrong(code))));
    assert.deepEqual(answer(await confirm(p, code)), [400, "code_expired"]);

    assert.equal((await post("/resend", p)).status, 200);
    assert.equal((await confirm(p, lastCode(email))).status, 200);
    assert.deepEqual(answer(await post("/resend", p)), [409, "no_email_change"]);
  });

  it("refuses an old code, and the code of an address asked for before", async () => {
    const p = await registerParent();
    const [first, second] = [newAddress(), newAddress()];
    await start(p, first);
    const old = lastCode(first);
    await start(p, second);
    if (lastCode(second) !== old) assert.equal((await confirm(p, old)).status, 400);
    await User.updateOne({ _id: p.userId }, { emailChangeExpiresAt: new Date(Date.now() - 1) });
    assert.deepEqual(answer(await confirm(p, lastCode(second))), [400, "code_expired"]);
    assert.equal(await emailOf(p), p.email);
  });

  it("says when the code could not be sent, and a failed notice changes nothing", async (t) => {
    const p = await registerParent();
    const email = newAddress();
    const fail = async () => {
      throw new Error("provider down");
    };
    t.mock.method(mailer, "sendEmailChangeCode", fail);
    assert.deepEqual(answer(await start(p, email)), [503, "email_not_sent"]);
    t.mock.restoreAll();
    assert.equal((await post("/resend", p)).status, 200);
    t.mock.method(mailer, "sendEmailChangedNotice", fail);
    assert.equal((await confirm(p, lastCode(email))).status, 200);
    assert.equal(await emailOf(p), email);
  });

  it("sends 5 codes an hour for one account", async () => {
    const p = await registerParent();
    for (let i = 0; i < 5; i += 1) assert.equal((await start(p, newAddress())).status, 200);
    assert.equal((await start(p, newAddress())).status, 429);
    assert.equal((await post("/resend", p)).status, 429);
  });

  it("is for parents only", async () => {
    const teacher = await makeStaff("teacher");
    assert.equal((await start(teacher, newAddress())).status, 403);
    assert.equal((await post("/confirm", {}, { code: "123456" })).status, 401);
  });
});
