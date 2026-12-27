import { approvalBody, scheduleToday } from "../../helpers/schedule.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import User from "../../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";

describe("who edited content last", () => {
  let author;
  let editor;
  let reviewer;
  let teacher;
  let parent;
  let competencyId;

  const create = async (overrides = {}) => {
    const res = await api("/content", {
      method: "POST",
      token: author.token,
      body: {
        title: "Lesson",
        type: "lesson",
        ageBand: "6-8",
        language: "ar",
        domain: "arabic",
        level: 1,
        estimatedMinutes: 10,
        competencies: [competencyId],
        ...overrides,
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.content;
  };
  const patch = (id, body, token) => api(`/content/${id}`, { method: "PATCH", token, body });
  const act = (id, action, token) =>
    api(`/content/${id}/${action}`, {
      method: "PATCH",
      body: action === "approve" ? approvalBody() : undefined,
      token,
    });

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
    editor = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    await User.updateOne({ _id: author.id }, { name: "Test Author" });
    await User.updateOne({ _id: editor.id }, { name: "Test Editor" });
    const competency = await Competency.create({
      domain: "arabic",
      code: "T-EDIT",
      name: { ar: "كفاءة", en: "Test competency" },
    });
    competencyId = String(competency._id);
  });
  after(stopTestApp);

  it("is the author at first, then whoever edits the draft", async () => {
    const content = await create();
    assert.deepEqual(content.updatedBy, { id: author.id, name: "Test Author" });

    const edited = await patch(content._id, { title: "Edited" }, editor.token);
    assert.equal(edited.status, 200);
    assert.deepEqual(edited.json.content.updatedBy, { id: editor.id, name: "Test Editor" });
    assert.equal(edited.json.content.createdBy, author.id);

    const read = await api(`/content/${content._id}`, { token: reviewer.token });
    assert.deepEqual(read.json.content.updatedBy, { id: editor.id, name: "Test Editor" });
  });

  it("does not change when the content is submitted, approved or published", async () => {
    const content = await create();
    const expected = { id: author.id, name: "Test Author" };

    for (const [action, token] of [
      ["submit-review", editor.token],
      ["approve", reviewer.token],
      ["publish", editor.token],
    ]) {
      if (action === "publish") await scheduleToday(content._id, reviewer);
      const res = await act(content._id, action, token);
      assert.equal(res.status, 200, action);
      assert.deepEqual(res.json.content.updatedBy, expected, action);
    }
  });

  it("is whoever made a new version, and the history keeps each version's own", async () => {
    const first = await create();
    assert.equal((await act(first._id, "publish", author.token)).status, 200);

    const made = await api(`/content/${first._id}/new-version`, {
      method: "POST",
      token: editor.token,
    });
    assert.equal(made.status, 201);
    assert.equal(made.json.content.updatedBy.name, "Test Editor");

    const history = await api(`/content/${first._id}/versions`, { token: author.token });
    assert.deepEqual(
      history.json.versions.map((version) => version.updatedBy.name),
      ["Test Author", "Test Editor"],
    );
  });

  it("cannot be sent by the client", async () => {
    const content = await create();
    const res = await patch(content._id, { title: "X", updatedBy: editor.id }, author.token);
    assert.equal(res.status, 400);
  });

  it("is null when nobody is known", async () => {
    const content = await create();
    const read = async () =>
      (await api(`/content/${content._id}`, { token: author.token })).json.content.updatedBy;

    // Content from before the field existed
    await Content.updateOne({ _id: content._id }, { $unset: { updatedBy: 1 } });
    assert.equal(await read(), null);

    // An account that no longer exists
    await Content.updateOne(
      { _id: content._id },
      { $set: { updatedBy: new mongoose.Types.ObjectId() } },
    );
    assert.equal(await read(), null);
  });

  it("is shown to the content team only, never to a parent or a teacher", async () => {
    const content = await create({ title: "Published lesson" });
    assert.equal((await act(content._id, "publish", author.token)).status, 200);

    const teamList = await api("/content?limit=100", { token: author.token });
    const inTeamList = teamList.json.items.find((item) => item._id === content._id);
    assert.equal(inTeamList.updatedBy.name, "Test Author");

    for (const reader of [parent, teacher]) {
      const one = await api(`/content/${content._id}`, { token: reader.token });
      assert.equal(one.status, 200);
      assert.ok(!("updatedBy" in one.json.content));

      const list = await api("/content?limit=100", { token: reader.token });
      const found = list.json.items.find((item) => item._id === content._id);
      assert.ok(found);
      assert.ok(!("updatedBy" in found));
    }
  });
});
