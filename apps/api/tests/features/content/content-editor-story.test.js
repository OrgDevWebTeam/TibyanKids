import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startTestApp, stopTestApp, api, apiUrl, makeStaff } from "../../helpers/api.js";

// Content editor (tibyan v2, "content admin", 119-4329): a story's challenge question in English and
// Arabic with no kind, its outcomes and its level, and the bin on its video row. Synthetic data.

const MP4 = Buffer.concat([
  Buffer.from("\0\0\0\x18ftypisom\0\0\0\0isommp42", "latin1"),
  Buffer.alloc(64),
]);

describe("editing a story", () => {
  let author;
  let mediaDir;

  const newStory = async () =>
    (
      await api("/content", {
        method: "POST",
        token: author.token,
        body: {
          title: "Asia & Sham: The lost lantern",
          type: "story",
          ageBand: "6-8",
          language: "en",
          domain: "future_skills",
          pillars: ["future_skills"],
          arabic: { title: "آسيا وشام: الفانوس الضائع" },
        },
      })
    ).json.content._id;
  const edit = (id, body) => api(`/content/${id}`, { method: "PATCH", token: author.token, body });
  const uploadVideo = (id) => {
    const form = new FormData();
    form.append("file", new Blob([MP4]), "asia-sham-lantern.mp4");
    return fetch(apiUrl(`/content/${id}/video`), {
      method: "PUT",
      headers: { authorization: `Bearer ${author.token}` },
      body: form,
    });
  };
  const removeVideo = (id, token = author.token) =>
    api(`/content/${id}/video`, { method: "DELETE", token });

  before(async () => {
    mediaDir = await mkdtemp(path.join(tmpdir(), "tibyan-editor-"));
    process.env.CONTENT_MEDIA_DIR = mediaDir;
    process.env.CONTENT_MEDIA_STORE = "local";
    await startTestApp();
    author = await makeStaff("content_admin");
  });

  after(async () => {
    await stopTestApp();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it("keeps the challenge question in both languages, with no kind, and the outcomes", async () => {
    const id = await newStory();
    const res = await edit(id, {
      challenge: { question: "What should Sham do with the lantern?" },
      arabic: {
        title: "آسيا وشام: الفانوس الضائع",
        challengeQuestion: "ماذا يجب أن تفعل شام بالفانوس؟",
      },
      outcomes: ["Explain why we return things that aren't ours"],
      level: "beginner",
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.content.challenge.question, "What should Sham do with the lantern?");
    assert.equal(res.json.content.challenge.type, undefined);
    assert.equal(res.json.content.arabic.challengeQuestion, "ماذا يجب أن تفعل شام بالفانوس؟");
    assert.deepEqual(res.json.content.outcomes, ["Explain why we return things that aren't ours"]);
    assert.equal(res.json.content.level, "beginner", "Level 1");

    const emptied = await edit(id, { challenge: null, arabic: { challengeQuestion: null } });
    assert.equal(emptied.status, 200, JSON.stringify(emptied.json));
    assert.equal(emptied.json.content.challenge, null);
    assert.equal(emptied.json.content.arabic.challengeQuestion, null);
  });

  it("refuses an Arabic question that is too long", async () => {
    const res = await edit(await newStory(), { arabic: { challengeQuestion: "س".repeat(301) } });
    assert.equal(res.status, 400);
  });

  it("takes the video off the draft with the bin", async () => {
    const id = await newStory();
    assert.equal((await uploadVideo(id)).status, 200);

    const res = await removeVideo(id);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.content.video, undefined);
    const again = await removeVideo(id);
    assert.equal(again.status, 200, "removing it twice is fine");
  });

  it("lets only the content team remove a video", async () => {
    const reviewer = await makeStaff("reviewer");
    const res = await removeVideo(await newStory(), reviewer.token);
    assert.equal(res.status, 403);
  });
});
