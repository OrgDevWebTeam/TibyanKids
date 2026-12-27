import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import { GENDERS } from "../../../src/shared/constants.js";

describe("a child's gender", () => {
  let token;

  before(async () => {
    await startTestApp();
    ({ token } = await registerParent());
  });
  after(stopTestApp);

  const update = (id, body) => api(`/children/${id}`, { method: "PATCH", token, body });

  it("is saved and returned", async () => {
    for (const gender of GENDERS) {
      const child = await createChild(token, { gender });

      const res = await api(`/children/${child.id}`, { token });
      assert.equal(res.json.child.gender, gender);
    }
  });

  it("is optional", async () => {
    const child = await createChild(token);

    assert.ok(child.id);
    assert.equal("gender" in child, false);
  });

  it("can be added or changed later", async () => {
    const child = await createChild(token);

    for (const gender of GENDERS) {
      const res = await update(child.id, { gender });
      assert.equal(res.status, 200);
      assert.equal(res.json.child.gender, gender);
    }
  });

  it("refuses any other value and keeps the old one", async () => {
    const child = await createChild(token, { gender: "female" });

    for (const gender of ["Male", "other", "", 1, null, { $ne: "" }]) {
      const res = await update(child.id, { gender });
      assert.equal(res.status, 400, JSON.stringify(gender));
    }
    const saved = await Child.findById(child.id);
    assert.equal(saved.gender, "female");
  });

  it("is checked by the model too", async () => {
    const child = new Child({ name: "Sara", gender: "other" });

    await assert.rejects(child.validate(), (error) => Boolean(error.errors.gender));
  });
});
