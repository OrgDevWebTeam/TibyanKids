import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startTestApp, stopTestApp, api, apiUrl, makeStaff } from "../../helpers/api.js";

// Drafts (tibyan v2, "content admin" · 13 · Drafts): the list of the signed-in person's own drafts,
// and "Delete this draft?", which removes a draft and its files for good. Synthetic data.

const MP4 = Buffer.concat([
  Buffer.from("\0\0\0\x18ftypisom\0\0\0\0isommp42", "latin1"),
  Buffer.alloc(64),
]);

describe("content drafts", () => {
  let author;
  let other;
  let mediaDir;

  const create = (token, body) => api("/content", { method: "POST", token, body });
  const remove = (token, id) => api(`/content/${id}/draft`, { method: "DELETE", token });
  const story = (title = "Asia & Sham: The lost lantern") => ({
    title,
    type: "story",
    ageBand: "6-8",
    language: "en",
    domain: "future_skills",
    pillars: ["future_skills"],
    arabic: { title: "آسيا وشام: الفانوس الضائع" },
  });
  const mission = (title = "Return something that isn't yours") => ({
    title,
    type: "task",
    ageBand: "6-8",
    language: "en",
    domain: "future_skills",
    pillars: ["future_skills", "character"],
    taskText: "Find one thing to give back today.",
    daily: false,
    taskDate: null,
  });
  const idOf = (res) => {
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.content._id;
  };
  /** A story with its mission and a second mission, linked by its package. */
  async function storyWithMissions(token = author.token) {
    const storyId = idOf(await create(token, story()));
    const first = idOf(await create(token, mission()));
    const second = idOf(await create(token, mission("Thank someone who helped you")));
    const linked = await api(`/stories/${storyId}/task`, {
      method: "PUT",
      token,
      body: { taskId: first, secondTaskId: second },
    });
    assert.ok([200, 201].includes(linked.status), JSON.stringify(linked.json));
    return { storyId, first, second };
  }

  before(async () => {
    mediaDir = await mkdtemp(path.join(tmpdir(), "tibyan-drafts-"));
    process.env.CONTENT_MEDIA_DIR = mediaDir;
    process.env.CONTENT_MEDIA_STORE = "local";
    await startTestApp();
    author = await makeStaff("content_admin");
    other = await makeStaff("content_admin");
  });

  after(async () => {
    await stopTestApp();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it("lists only the signed-in person's drafts with mine=true", async () => {
    const mine = idOf(await create(author.token, mission("My draft")));
    const theirs = idOf(await create(other.token, mission("Their draft")));
    const res = await api("/content?status=draft&mine=true&limit=100", { token: author.token });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const ids = res.json.items.map((item) => item._id);
    assert.ok(ids.includes(mine));
    assert.ok(!ids.includes(theirs));
    assert.equal((await api("/content?mine=yes", { token: author.token })).status, 400);
  });

  it("deletes a draft for good, and only the person who made it can", async () => {
    const id = idOf(await create(author.token, mission("Say thank you")));
    assert.equal((await remove(other.token, id)).status, 403);

    const res = await remove(author.token, id);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.deepEqual(res.json.deleted, [id]);
    assert.equal((await api(`/content/${id}`, { token: author.token })).status, 404);
    assert.equal((await remove(author.token, id)).status, 404);
    assert.equal((await remove(author.token, "not-an-id")).status, 404);
  });

  it("keeps content that was sent to review", async () => {
    const id = idOf(
      await create(author.token, {
        ...mission("Help at home"),
        domain: "character",
        pillars: ["character"],
        arabic: { title: "ساعد في البيت", taskText: "ساعد أهلك في عمل واحد اليوم." },
        taskDate: "2027-01-15",
      }),
    );
    const sent = await api(`/content/${id}/submit-review`, {
      method: "PATCH",
      token: author.token,
    });
    assert.equal(sent.status, 200, JSON.stringify(sent.json));
    assert.equal((await remove(author.token, id)).status, 409);
  });

  it("deletes a story draft with its draft missions and its package", async () => {
    const { storyId, first, second } = await storyWithMissions();
    const res = await remove(author.token, storyId);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.deepEqual(new Set(res.json.deleted), new Set([storyId, first, second]));
    for (const id of [storyId, first, second]) {
      assert.equal((await api(`/content/${id}`, { token: author.token })).status, 404);
    }
    const pack = await api(`/stories/${storyId}/task`, { token: author.token });
    assert.equal(pack.status, 404);
  });

  it("takes a deleted mission out of its story", async () => {
    const { storyId, first, second } = await storyWithMissions();
    assert.equal((await remove(author.token, second)).status, 200);
    const kept = await api(`/stories/${storyId}/task`, { token: author.token });
    assert.equal(kept.status, 200, JSON.stringify(kept.json));
    assert.equal(kept.json.package.secondTaskId, null);

    // Without its mission the draft package goes; the story stays
    assert.equal((await remove(author.token, first)).status, 200);
    assert.equal((await api(`/stories/${storyId}/task`, { token: author.token })).status, 404);
    assert.equal((await api(`/content/${storyId}`, { token: author.token })).status, 200);
  });

  it("removes the draft's video file", async () => {
    const id = idOf(await create(author.token, story("The kind neighbour")));
    const form = new FormData();
    form.append("durationSeconds", "60");
    form.append("file", new Blob([MP4]), "kind-neighbour.mp4");
    const sent = await fetch(apiUrl(`/content/${id}/video`), {
      method: "PUT",
      headers: { authorization: `Bearer ${author.token}` },
      body: form,
    });
    assert.equal(sent.status, 200);
    const before = (await readdir(mediaDir)).length;
    assert.equal((await remove(author.token, id)).status, 200);
    assert.equal((await readdir(mediaDir)).length, before - 1);
  });
});
