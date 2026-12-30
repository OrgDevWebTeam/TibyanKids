import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import { MAX_PIN_ATTEMPTS } from "../../../src/shared/security/childPin.js";

describe("a child's PIN (FR-AUTH-002)", () => {
  let parent;
  let other;

  before(async () => {
    await startTestApp();
    parent = await registerParent();
    other = await registerParent();
  });
  after(stopTestApp);

  const setPin = (id, pin, token = parent.token) =>
    api(`/children/${id}/pin`, { method: "PUT", token, body: { pin } });
  const verify = (id, pin, token = parent.token) =>
    api(`/children/${id}/pin/verify`, { method: "POST", token, body: { pin } });
  const stored = (id) =>
    Child.findById(id).select("+pinHash +pinFailedAttempts +pinLockedUntil").lean();

  it("is set when the child is added, and a child cannot be added without one", async () => {
    // Required on Add child since 2026-12-30
    for (const pin of [undefined, "", "123", "abcd", 1234, { $ne: "" }]) {
      const res = await api("/children", {
        method: "POST",
        token: parent.token,
        body: { name: "Sara", dateOfBirth: "2017-03-15", ...(pin === undefined ? {} : { pin }) },
      });
      assert.equal(res.status, 400, JSON.stringify(pin));
    }
    const child = await createChild(parent.token, { pin: "0427" });
    assert.equal(child.hasPin, true);
    assert.equal(JSON.stringify(child).includes("0427"), false);
    assert.equal((await verify(child.id, "0427")).status, 200);
    assert.equal((await verify(child.id, "1234")).status, 400);
  });

  it("says so for a child added before the PIN was required", async () => {
    const child = await createChild(parent.token);
    await Child.updateOne(
      { _id: child.id },
      { $set: { pinSetAt: null }, $unset: { pinHash: "", pinSealed: "" } },
    );
    const res = await verify(child.id, "1234");
    assert.equal(res.status, 409);
    assert.equal(res.json.error, "pin_not_set");
  });

  it("can be set, then the right PIN is accepted and a wrong one refused", async () => {
    const child = await createChild(parent.token);
    assert.equal((await setPin(child.id, "0427")).status, 200);

    const list = await api("/children", { token: parent.token });
    assert.equal(list.json.children.find((c) => c.id === child.id).hasPin, true);

    const right = await verify(child.id, "0427");
    assert.equal(right.status, 200);
    assert.deepEqual(right.json, { ok: true });

    const wrong = await verify(child.id, "0428");
    assert.equal(wrong.status, 400);
    assert.equal(wrong.json.error, "invalid_pin");
    assert.equal(wrong.json.attemptsLeft, MAX_PIN_ATTEMPTS - 1);
  });

  it("is never stored as it is, nor in what the child's own routes return", async () => {
    const child = await createChild(parent.token);
    await setPin(child.id, "0427");

    const saved = await stored(child.id);
    assert.match(saved.pinHash, /^\$2[aby]\$10\$/);
    assert.equal(JSON.stringify(saved).includes("0427"), false);

    for (const res of [
      await api(`/children/${child.id}`, { token: parent.token }),
      await api("/children", { token: parent.token }),
      await api(`/children/${child.id}`, {
        method: "PATCH",
        token: parent.token,
        body: { name: "Sara" },
      }),
    ]) {
      const text = JSON.stringify(res.json);
      assert.equal(
        /pinHash|pinSealed|pinFailedAttempts|pinLockedUntil|pinSetAt/.test(text),
        false,
        text,
      );
    }
  });

  it("is shown to the child's own parent only, also an easy one", async () => {
    const read = (id, token = parent.token) => api(`/children/${id}/pin`, { token });
    const child = await createChild(parent.token, { pin: "0427" });
    assert.deepEqual((await read(child.id)).json, { status: "success", hasPin: true, pin: "0427" });

    for (const pin of ["1111", "1234", "0427"]) {
      assert.equal((await setPin(child.id, pin)).status, 200);
      assert.deepEqual((await read(child.id)).json, { status: "success", hasPin: true, pin });
    }
    assert.equal((await read(child.id, other.token)).status, 404);
    for (const role of ["teacher", "platform_admin"]) {
      assert.equal((await read(child.id, (await makeStaff(role)).token)).status, 403, role);
    }

    // One from before a PIN could be shown: it appears once the child has typed it
    await Child.updateOne({ _id: child.id }, { $unset: { pinSealed: "" } });
    assert.deepEqual((await read(child.id)).json, { status: "success", hasPin: true, pin: null });
    await verify(child.id, "0428");
    assert.equal((await read(child.id)).json.pin, null);
    await verify(child.id, "0427");
    assert.equal((await read(child.id)).json.pin, "0427");
  });

  it("locks after 5 wrong PINs, refuses even the right one, and audits the lock once", async () => {
    const child = await createChild(parent.token);
    await setPin(child.id, "0427");

    for (let left = MAX_PIN_ATTEMPTS - 1; left > 0; left -= 1) {
      const res = await verify(child.id, "1111");
      assert.equal(res.status, 400);
      assert.equal(res.json.attemptsLeft, left);
    }
    const last = await verify(child.id, "1111");
    assert.equal(last.status, 423);
    assert.equal(last.json.error, "pin_locked");

    assert.equal((await verify(child.id, "0427")).status, 423);
    assert.equal((await verify(child.id, "1111")).status, 423);

    const events = await AuditEvent.find({ action: "child.pin_locked", targetId: child.id });
    assert.equal(events.length, 1);
    assert.equal(String(events[0].actorId), parent.userId);
  });

  it("unlocks when the lock time is over, with a fresh count", async () => {
    const child = await createChild(parent.token);
    await setPin(child.id, "0427");
    for (let i = 0; i < MAX_PIN_ATTEMPTS; i += 1) await verify(child.id, "1111");
    assert.equal((await verify(child.id, "0427")).status, 423);

    await Child.updateOne({ _id: child.id }, { pinLockedUntil: new Date(Date.now() - 1000) });

    const wrong = await verify(child.id, "1111");
    assert.equal(wrong.status, 400);
    assert.equal(wrong.json.attemptsLeft, MAX_PIN_ATTEMPTS - 1);
    assert.equal((await verify(child.id, "0427")).status, 200);
  });

  it("a right PIN resets the count of wrong ones", async () => {
    const child = await createChild(parent.token);
    await setPin(child.id, "0427");
    for (let i = 0; i < MAX_PIN_ATTEMPTS - 1; i += 1) await verify(child.id, "1111");

    assert.equal((await verify(child.id, "0427")).status, 200);
    assert.equal((await stored(child.id)).pinFailedAttempts, 0);
    assert.equal((await verify(child.id, "1111")).json.attemptsLeft, MAX_PIN_ATTEMPTS - 1);
  });

  it("counts tries sent at the same moment, so no more than 5 are checked", async () => {
    const child = await createChild(parent.token);
    await setPin(child.id, "0427");

    const answers = await Promise.all(Array.from({ length: 12 }, () => verify(child.id, "1111")));
    assert.equal(answers.filter((res) => res.status === 400).length, MAX_PIN_ATTEMPTS - 1);
    assert.equal(answers.filter((res) => res.status === 423).length, 12 - (MAX_PIN_ATTEMPTS - 1));
    assert.equal((await stored(child.id)).pinFailedAttempts, MAX_PIN_ATTEMPTS);
  });

  it("a new PIN replaces the old one and ends a lock", async () => {
    const child = await createChild(parent.token);
    await setPin(child.id, "0427");
    for (let i = 0; i < MAX_PIN_ATTEMPTS; i += 1) await verify(child.id, "1111");

    assert.equal((await setPin(child.id, "9876")).status, 200);
    assert.equal((await verify(child.id, "0427")).status, 400);
    assert.equal((await verify(child.id, "9876")).status, 200);
  });

  it("cannot be removed, only changed", async () => {
    const child = await createChild(parent.token);
    await setPin(child.id, "0427");

    const res = await api(`/children/${child.id}/pin`, { method: "DELETE", token: parent.token });
    assert.equal(res.status, 404);
    assert.equal((await verify(child.id, "0427")).status, 200);
  });

  it("refuses anything but 4 digits", async () => {
    const child = await createChild(parent.token);
    const before = (await stored(child.id)).pinHash;
    for (const pin of ["123", "12345", "abcd", " 1234", "", 1234, null, { $ne: "" }]) {
      assert.equal((await setPin(child.id, pin)).status, 400, JSON.stringify(pin));
      assert.equal((await verify(child.id, pin)).status, 400, JSON.stringify(pin));
    }
    const extra = await api(`/children/${child.id}/pin`, {
      method: "PUT",
      token: parent.token,
      body: { pin: "1234", hint: "birthday" },
    });
    assert.equal(extra.status, 400);
    assert.equal((await stored(child.id)).pinHash, before);
  });

  it("cannot be set through the normal child update", async () => {
    const child = await createChild(parent.token);
    for (const body of [
      { pinHash: "x" },
      { pinSetAt: new Date().toISOString() },
      { pin: "1234" },
    ]) {
      const res = await api(`/children/${child.id}`, {
        method: "PATCH",
        token: parent.token,
        body,
      });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });

  it("another family cannot set or check it", async () => {
    const child = await createChild(parent.token);
    await setPin(child.id, "0427");

    assert.equal((await setPin(child.id, "1111", other.token)).status, 404);
    assert.equal((await verify(child.id, "0427", other.token)).status, 404);

    // Their tries do not count against the child either
    assert.ok(!(await stored(child.id)).pinFailedAttempts);
    assert.equal((await verify(child.id, "0427")).status, 200);
  });

  it("needs a signed-in parent", async () => {
    const child = await createChild(parent.token);
    const res = await api(`/children/${child.id}/pin/verify`, {
      method: "POST",
      body: { pin: "1234" },
    });
    assert.equal(res.status, 401);
  });
});
