import { approvalBody, scheduleToday } from "../../helpers/schedule.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";

const EDITOR = {
  pillars: ["character", "arabic"],
  outcomes: ["Explain why we return things that are not ours", "Choose the honest action"],
  challenge: { type: "honest_action", question: "What should Sham do with the lantern?" },
  taskText: "Return something you borrowed and say thank you",
  taskDate: "2026-12-20",
};

describe("the editor fields of content", () => {
  let admin;
  let reviewer;
  let parent;
  let competencyId;

  const post = (overrides = {}) =>
    api("/content", {
      method: "POST",
      token: admin.token,
      body: {
        title: "The lost lantern",
        type: "lesson",
        ageBand: "6-8",
        language: "ar",
        domain: "character",
        level: 1,
        estimatedMinutes: 15,
        competencies: [competencyId],
        ...overrides,
      },
    });
  const create = async (overrides) => {
    const res = await post(overrides);
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.content;
  };
  const patch = (path, body, user = admin) =>
    api(`/content/${path}`, { method: "PATCH", token: user.token, body });
  const edit = async (id, body) => {
    const res = await patch(id, body);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.content;
  };
  const editorFields = ({ pillars, outcomes, challenge, taskText, taskDate }) => ({
    pillars,
    outcomes,
    challenge,
    taskText,
    taskDate,
  });

  before(async () => {
    await startTestApp();
    admin = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    parent = await registerParent();
    const competency = await Competency.create({
      domain: "character",
      code: "T-EDITOR",
      name: { ar: "كفاءة", en: "Test competency" },
    });
    competencyId = String(competency._id);
  });
  after(stopTestApp);

  it("are saved, edited, emptied and copied to a new version", async () => {
    const made = await create(EDITOR);
    assert.deepEqual(editorFields(made), EDITOR);

    const emptied = await edit(made._id, { challenge: null, taskText: null, taskDate: null });
    assert.deepEqual(editorFields(emptied), {
      ...EDITOR,
      challenge: null,
      taskText: null,
      taskDate: null,
    });

    await edit(made._id, EDITOR);
    assert.equal((await patch(`${made._id}/publish`)).status, 200);
    const next = await api(`/content/${made._id}/new-version`, {
      method: "POST",
      token: admin.token,
    });
    assert.equal(next.status, 201);
    assert.deepEqual(editorFields(next.json.content), EDITOR);
  });

  it("are optional, and the main domain is then the only pillar", async () => {
    const made = await create();
    assert.deepEqual(editorFields(made), {
      pillars: ["character"],
      outcomes: [],
      challenge: null,
      taskText: null,
      taskDate: null,
    });

    // Content saved before these fields existed
    await Content.collection.updateOne(
      { _id: (await Content.findById(made._id))._id },
      { $unset: { pillars: 1, outcomes: 1, challenge: 1, taskText: 1, taskDate: 1 } },
    );
    const { json } = await api(`/content/${made._id}`, { token: admin.token });
    assert.deepEqual(json.content.pillars, ["character"]);
    assert.deepEqual((await edit(made._id, { title: "New title" })).pillars, ["character"]);
  });

  it("the main domain always stays one of the pillars", async () => {
    const { _id } = await create({ pillars: ["character", "arabic"] });

    // Only the domain changes: it takes the place of the old one
    const moved = await edit(_id, { domain: "future_skills" });
    assert.deepEqual(moved.pillars, ["future_skills", "arabic"]);
    // To one that is already there: never twice
    assert.deepEqual((await edit(_id, { domain: "arabic" })).pillars, ["arabic"]);

    assert.equal((await patch(_id, { pillars: ["character"] })).status, 400);
    assert.equal((await post({ pillars: ["arabic"] })).status, 400);
    assert.deepEqual((await Content.findById(_id)).pillars.toObject(), ["arabic"]);
  });

  it("a Quran or faith pillar always needs a review, whatever the main domain is", async () => {
    for (const pillar of ["quran", "faith"]) {
      const made = await create({ pillars: ["character", pillar], reviewRequired: false });
      assert.equal(made.reviewRequired, true);
      assert.equal((await patch(`${made._id}/publish`)).status, 409);
    }

    // Added later too
    const { _id } = await create();
    const edited = await edit(_id, { pillars: ["character", "faith"], reviewRequired: false });
    assert.equal(edited.reviewRequired, true);
    assert.equal((await patch(`${_id}/publish`)).status, 409);
    assert.equal((await patch(`${_id}/submit-review`)).status, 200);
    assert.equal((await patch(`${_id}/approve`, approvalBody(), reviewer)).status, 200);
    await scheduleToday(_id, reviewer);
    assert.equal((await patch(`${_id}/publish`)).status, 200);
  });

  it("wrong values are refused", async () => {
    const wrong = [
      { pillars: [] },
      { pillars: ["character", "character"] },
      { pillars: ["character", "manners"] },
      { outcomes: [" "] },
      { outcomes: ["x".repeat(201)] },
      { outcomes: Array(11).fill("An outcome") },
      { challenge: { type: "honest_action" } },
      { challenge: { type: "Honest action", question: "What?" } },
      { challenge: { type: "honest_action", question: "What?", answer: "Return it" } },
      { taskText: "" },
      { taskText: "x".repeat(501) },
      { taskDate: "2026-02-30" },
      { taskDate: "2026-12-14T06:00:00Z" },
    ];
    for (const body of wrong) {
      assert.equal((await post(body)).status, 400, JSON.stringify(body));
    }
  });

  it("families read them, except the task and its day", async () => {
    const { _id } = await create(EDITOR);
    assert.equal((await patch(`${_id}/publish`)).status, 200);

    const one = await api(`/content/${_id}`, { token: parent.token });
    const list = await api("/content?limit=100", { token: parent.token });
    for (const content of [one.json.content, list.json.items.find((item) => item._id === _id)]) {
      assert.deepEqual(content.pillars, EDITOR.pillars);
      assert.deepEqual(content.outcomes, EDITOR.outcomes);
      assert.deepEqual(content.challenge, EDITOR.challenge);
      assert.ok(!("taskText" in content) && !("taskDate" in content));
    }
  });
});
