import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startTestApp, stopTestApp, api, apiUrl, makeStaff } from "../../helpers/api.js";

// Add content · Story (tibyan v2, "content admin", steps 1 and 3): the story's title in English and
// Arabic with an optional video, then its mission and an optional second mission. Synthetic data.

const MP4 = Buffer.concat([
  Buffer.from("\0\0\0\x18ftypisom\0\0\0\0isommp42", "latin1"),
  Buffer.alloc(64),
]);

describe("adding a story", () => {
  let author;
  let mediaDir;

  const create = (body) => api("/content", { method: "POST", token: author.token, body });
  const savePackage = (storyId, body) =>
    api(`/stories/${storyId}/task`, { method: "PUT", token: author.token, body });
  const story = () => ({
    title: "Asia & Sham: The lost lantern",
    type: "story",
    ageBand: "6-8",
    language: "en",
    domain: "future_skills",
    pillars: ["future_skills"],
    arabic: { title: "آسيا وشام: الفانوس الضائع" },
  });
  const mission = (overrides = {}) => ({
    title: "Return something that isn't yours",
    type: "task",
    ageBand: "6-8",
    language: "en",
    domain: "future_skills",
    pillars: ["future_skills", "faith", "character"],
    taskText: "With a grown-up, find one thing to give back to its owner today.",
    arabic: { title: "أعِد شيئًا ليس لك", taskText: "مع أحد الكبار، ابحث عن شيء تعيده اليوم." },
    daily: false,
    taskDate: null,
    ...overrides,
  });

  before(async () => {
    mediaDir = await mkdtemp(path.join(tmpdir(), "tibyan-story-"));
    process.env.CONTENT_MEDIA_DIR = mediaDir;
    process.env.CONTENT_MEDIA_STORE = "local";
    await startTestApp();
    author = await makeStaff("content_admin");
  });

  after(async () => {
    await stopTestApp();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it("saves a story draft with no level and no time, as the design asks for neither", async () => {
    const res = await create(story());
    assert.equal(res.status, 201, JSON.stringify(res.json));
    assert.equal(res.json.content.arabic.title, "آسيا وشام: الفانوس الضائع");
    assert.equal(res.json.content.level, undefined);
    assert.equal(res.json.content.estimatedMinutes, undefined);
  });

  it("keeps a video for a story, which counts as the story's video", async () => {
    const id = (await create(story())).json.content._id;
    const form = new FormData();
    form.append("durationSeconds", "252");
    form.append("file", new Blob([MP4]), "asia-sham-lost-lantern.mp4");
    const res = await fetch(apiUrl(`/content/${id}/video`), {
      method: "PUT",
      headers: { authorization: `Bearer ${author.token}` },
      body: form,
    });
    const json = await res.json();
    assert.equal(res.status, 200, JSON.stringify(json));
    assert.equal(json.content.video.status, "ready");
    assert.equal(json.content.video.durationSeconds, 252);

    const submitted = await api(`/content/${id}/submit-review`, {
      method: "PATCH",
      token: author.token,
    });
    const codes = (submitted.json.problems ?? []).map((problem) => problem.code);
    assert.ok(!codes.includes("video_missing"), JSON.stringify(codes));
  });

  it("links the story to its mission and an optional second mission", async () => {
    const storyId = (await create(story())).json.content._id;
    const first = (await create(mission())).json.content._id;
    const second = (
      await create(
        mission({
          title: "Thank someone who helped you",
          domain: "character",
          pillars: ["character"],
          taskDate: "2026-12-22",
        }),
      )
    ).json.content._id;

    const res = await savePackage(storyId, { taskId: first, secondTaskId: second });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    assert.equal(res.json.package.taskId, first);
    assert.equal(res.json.package.secondTaskId, second);

    // Turning the second mission off
    const off = await savePackage(storyId, { taskId: first, secondTaskId: null });
    assert.equal(off.status, 200, JSON.stringify(off.json));
    assert.equal(off.json.package.secondTaskId, null);
  });

  it("refuses a second mission that is not another task", async () => {
    const storyId = (await create(story())).json.content._id;
    const first = (await create(mission())).json.content._id;
    const otherStory = (await create(story())).json.content._id;

    const same = await savePackage(storyId, { taskId: first, secondTaskId: first });
    assert.equal(same.status, 400, JSON.stringify(same.json));
    const notTask = await savePackage(storyId, { taskId: first, secondTaskId: otherStory });
    assert.equal(notTask.status, 400, JSON.stringify(notTask.json));
  });
});
