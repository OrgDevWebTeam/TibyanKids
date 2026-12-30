import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import { CHILD_NICKNAME_MAX_LENGTH } from "../../../src/shared/constants.js";

describe("a child's nickname", () => {
  let token;

  before(async () => {
    await startTestApp();
    ({ token } = await registerParent());
  });
  after(stopTestApp);

  const create = (body) => api("/children", { method: "POST", token, body });
  const update = (id, body) => api(`/children/${id}`, { method: "PATCH", token, body });
  const year = new Date().getFullYear() - 9;

  it("is saved and returned", async () => {
    const child = await createChild(token, { nickname: "Soso" });
    assert.equal(child.nickname, "Soso");

    const res = await api(`/children/${child.id}`, { token });
    assert.equal(res.json.child.nickname, "Soso");
  });

  it("is optional", async () => {
    const child = await createChild(token);

    assert.ok(child.id);
    assert.equal("nickname" in child, false);
  });

  it("can be added or changed later", async () => {
    const child = await createChild(token);

    for (const nickname of ["Soso", "سوسو"]) {
      const res = await update(child.id, { nickname });
      assert.equal(res.status, 200);
      assert.equal(res.json.child.nickname, nickname);
    }
  });

  it("has spaces trimmed", async () => {
    const child = await createChild(token, { nickname: "  Soso  " });

    assert.equal(child.nickname, "Soso");
  });

  it(`allows ${CHILD_NICKNAME_MAX_LENGTH} characters and refuses one more`, async () => {
    const longest = "a".repeat(CHILD_NICKNAME_MAX_LENGTH);
    const ok = await create({
      name: "Sara",
      dateOfBirth: `${year}-03-15`,
      pin: "1234",
      nickname: longest,
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.json.child.nickname, longest);

    const tooLong = await create({
      name: "Sara",
      dateOfBirth: `${year}-03-15`,
      pin: "1234",
      nickname: `${longest}a`,
    });
    assert.equal(tooLong.status, 400);
  });

  it("refuses an empty or wrong value and keeps the old one", async () => {
    const child = await createChild(token, { nickname: "Soso" });

    for (const nickname of ["", "   ", "a".repeat(51), 1, null, { $ne: "" }]) {
      const res = await update(child.id, { nickname });
      assert.equal(res.status, 400, JSON.stringify(nickname));
    }
    const saved = await Child.findById(child.id);
    assert.equal(saved.nickname, "Soso");
  });

  it("is checked by the model too", async () => {
    const child = new Child({ name: "Sara", nickname: "a".repeat(51) });

    await assert.rejects(child.validate(), (error) => Boolean(error.errors.nickname));
  });
});
