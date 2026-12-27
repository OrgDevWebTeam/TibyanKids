import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import { CHILD_AVATAR_IDS } from "../../../src/shared/constants.js";

describe("a child's avatar", () => {
  let token;

  before(async () => {
    await startTestApp();
    ({ token } = await registerParent());
  });

  after(stopTestApp);

  const create = (body) => api("/children", { method: "POST", token, body });
  const update = (id, body) => api(`/children/${id}`, { method: "PATCH", token, body });

  const year = new Date().getFullYear() - 9;

  it("saves and returns the selected avatar", async () => {
    const child = await createChild(token, { avatarId: "girl-34" });

    assert.equal(child.avatarId, "girl-34");

    const res = await api(`/children/${child.id}`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.json.child.avatarId, "girl-34");
  });

  it("defaults to null when no avatar is selected", async () => {
    const child = await createChild(token);

    assert.ok(child.id);
    assert.equal(child.avatarId, null);
  });

  it("accepts all ten supported avatar IDs", async () => {
    const child = await createChild(token);

    assert.equal(CHILD_AVATAR_IDS.length, 10);

    for (const avatarId of CHILD_AVATAR_IDS) {
      const res = await update(child.id, { avatarId });

      assert.equal(res.status, 200);
      assert.equal(res.json.child.avatarId, avatarId);
    }
  });

  it("allows an avatar to be removed", async () => {
    const child = await createChild(token, { avatarId: "girl-34" });

    const res = await update(child.id, { avatarId: null });

    assert.equal(res.status, 200);
    assert.equal(res.json.child.avatarId, null);

    const saved = await Child.findById(child.id);
    assert.equal(saved.avatarId, null);
  });

  it("rejects an invalid avatar during creation", async () => {
    const res = await create({
      name: "Sara",
      dateOfBirth: `${year}-03-15`,
      avatarId: "girl-99",
    });

    assert.equal(res.status, 400);
  });

  it("rejects invalid updates and preserves the selected avatar", async () => {
    const child = await createChild(token, { avatarId: "girl-34" });

    for (const avatarId of ["", "girl-99", "boy-99", 123, { $ne: "" }]) {
      const res = await update(child.id, { avatarId });

      assert.equal(res.status, 400, JSON.stringify(avatarId));
    }

    const saved = await Child.findById(child.id);
    assert.equal(saved.avatarId, "girl-34");
  });

  it("preserves the avatar when another field is updated", async () => {
    const child = await createChild(token, { avatarId: "girl-34" });

    const res = await update(child.id, { nickname: "Soso" });

    assert.equal(res.status, 200);
    assert.equal(res.json.child.avatarId, "girl-34");
  });

  it("returns the selected avatar in the child list", async () => {
    const child = await createChild(token, { avatarId: "boy-11" });

    const res = await api("/children", { token });

    assert.equal(res.status, 200);

    const listed = res.json.children.find((item) => item.id === child.id);

    assert.ok(listed);
    assert.equal(listed.avatarId, "boy-11");
  });

  it("allows avatar selection before consent is granted", async () => {
    const child = await createChild(token);

    assert.equal(child.status, "pending_consent");

    const res = await update(child.id, { avatarId: "girl-38" });

    assert.equal(res.status, 200);
    assert.equal(res.json.child.avatarId, "girl-38");
    assert.equal(res.json.child.status, "pending_consent");
  });

  it("prevents another family from changing the avatar", async () => {
    const child = await createChild(token, { avatarId: "girl-34" });
    const otherParent = await registerParent();

    const res = await api(`/children/${child.id}`, {
      method: "PATCH",
      token: otherParent.token,
      body: { avatarId: "boy-11" },
    });

    assert.equal(res.status, 404);

    const saved = await Child.findById(child.id);
    assert.equal(saved.avatarId, "girl-34");
  });

  it("validates avatar IDs at the model level", async () => {
    const child = new Child({
      name: "Sara",
      avatarId: "invalid-avatar",
    });

    await assert.rejects(child.validate(), (error) => Boolean(error.errors.avatarId));
  });
});
