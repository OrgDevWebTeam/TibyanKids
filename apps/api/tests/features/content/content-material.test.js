import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import Competency from "../../../src/features/progress/models/Competency.js";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";

describe("content learning materials", () => {
  let admin;
  let parent;
  let reviewer;
  let competencyId;
  let mediaDir;

  const textMaterial = {
    format: "text",
    text: "Learning about generosity",
  };

  const slidesMaterial = {
    format: "slides",
    slides: [
      { title: "Introduction", text: "What is generosity?" },
      { title: "Example", text: "Sharing with others" },
    ],
  };

  const challengeMaterial = {
    format: "challenge",
    questions: [
      {
        prompt: "What would you do?",
        options: ["Share", "Keep everything"],
      },
    ],
  };

  const pdf = Buffer.from("%PDF-1.4\nTest document\n%%EOF");

  const video = Buffer.from([
    0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0, 105, 115, 111, 109, 109, 112,
    52, 50,
  ]);

  before(async () => {
    mediaDir = await mkdtemp(path.join(tmpdir(), "tibyan-content-"));
    process.env.CONTENT_MEDIA_DIR = mediaDir;
    process.env.CONTENT_MEDIA_STORE = "local";

    await startTestApp();

    admin = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    parent = await registerParent();

    const competency = await Competency.create({
      domain: "character",
      code: "CONTENT-MATERIAL-TEST",
      name: { ar: "الكرم", en: "Generosity" },
    });

    competencyId = String(competency._id);
  });

  after(async () => {
    await stopTestApp();
    if (mediaDir) {
      await rm(mediaDir, { recursive: true, force: true });
    }
  });

  const create = (overrides = {}, token = admin.token) =>
    api("/content", {
      method: "POST",
      token,
      body: {
        title: "Generosity lesson",
        type: "lesson",
        ageBand: "9-11",
        language: "en",
        domain: "character",
        level: 1,
        estimatedMinutes: 5,
        competencies: [competencyId],
        ...overrides,
      },
    });

  const createDraft = async (overrides = {}) => {
    const res = await create(overrides);
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.content;
  };

  const edit = (id, body) =>
    api(`/content/${id}`, {
      method: "PATCH",
      token: admin.token,
      body,
    });

  const publish = (id) =>
    api(`/content/${id}/publish`, {
      method: "PATCH",
      token: admin.token,
    });

  const archive = (id, token = admin.token) =>
    api(`/content/${id}`, {
      method: "DELETE",
      token,
    });

  const newVersion = (id) =>
    api(`/content/${id}/new-version`, {
      method: "POST",
      token: admin.token,
    });

  const upload = async (id, data, mimeType, fileName, token = admin.token) => {
    const form = new FormData();
    form.append("file", new Blob([data], { type: mimeType }), fileName);

    const res = await fetch(apiUrl(`/content/${id}/media`), {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });

    return {
      status: res.status,
      json: await res.json().catch(() => ({})),
    };
  };

  const download = (id, token) =>
    fetch(apiUrl(`/content/${id}/media`), {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  const uploadPdf = async (id) => {
    const res = await upload(id, pdf, "application/pdf", "lesson.pdf");
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res;
  };

  it("creates text content", async () => {
    const content = await createDraft({
      material: textMaterial,
    });

    assert.deepEqual(content.material, textMaterial);
  });

  it("edits text content", async () => {
    const content = await createDraft({
      material: textMaterial,
    });

    const material = {
      format: "text",
      text: "Updated lesson",
    };

    const res = await edit(content._id, { material });

    assert.equal(res.status, 200);
    assert.deepEqual(res.json.content.material, material);
  });

  it("creates ordered slides", async () => {
    const content = await createDraft({
      material: slidesMaterial,
    });

    assert.deepEqual(content.material, slidesMaterial);
  });

  it("edits slides", async () => {
    const content = await createDraft({
      material: slidesMaterial,
    });

    const material = {
      format: "slides",
      slides: [{ title: "New slide", text: "New material" }],
    };

    const res = await edit(content._id, { material });

    assert.equal(res.status, 200);
    assert.deepEqual(res.json.content.material, material);
  });

  it("creates an independent challenge", async () => {
    const content = await createDraft({
      type: "activity",
      material: challengeMaterial,
    });

    assert.deepEqual(content.material, challengeMaterial);
  });

  it("edits an independent challenge", async () => {
    const content = await createDraft({
      type: "activity",
      material: challengeMaterial,
    });

    const material = {
      format: "challenge",
      questions: [
        {
          prompt: "Updated question",
          options: ["Yes", "No"],
        },
      ],
    };

    const res = await edit(content._id, { material });

    assert.equal(res.status, 200);
    assert.deepEqual(res.json.content.material, material);
  });

  it("rejects empty text", async () => {
    const res = await create({
      material: { format: "text", text: "" },
    });

    assert.equal(res.status, 400);
  });

  it("rejects empty slides", async () => {
    const res = await create({
      material: { format: "slides", slides: [] },
    });

    assert.equal(res.status, 400);
  });

  it("rejects a challenge with only one option", async () => {
    const res = await create({
      material: {
        format: "challenge",
        questions: [{ prompt: "Question", options: ["Only option"] }],
      },
    });

    assert.equal(res.status, 400);
  });

  it("rejects client-supplied storage references", async () => {
    const res = await create({
      material: {
        format: "file",
        storageKey: "123",
        mimeType: "application/pdf",
        size: 100,
        fileName: "test.pdf",
      },
    });

    assert.equal(res.status, 400);
  });

  it("uploads and retrieves a PDF", async () => {
    const content = await createDraft();
    const res = await uploadPdf(content._id);

    assert.equal(res.json.content.material.format, "file");

    const file = await download(content._id, admin.token);

    assert.equal(file.status, 200);
    assert.match(file.headers.get("content-type"), /application\/pdf/);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), pdf);
  });

  it("uploads and retrieves MP4 media", async () => {
    const content = await createDraft();

    const res = await upload(content._id, video, "video/mp4", "lesson.mp4");

    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.content.material.format, "video");

    const file = await download(content._id, admin.token);

    assert.equal(file.status, 200);
    assert.match(file.headers.get("content-type"), /video\/mp4/);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), video);
  });

  it("replaces media in a draft", async () => {
    const content = await createDraft();

    await uploadPdf(content._id);

    const replacement = Buffer.from("%PDF-1.4\nReplacement\n%%EOF");

    const res = await upload(content._id, replacement, "application/pdf", "new.pdf");

    assert.equal(res.status, 200);
    assert.equal(res.json.content.material.fileName, "new.pdf");

    const file = await download(content._id, admin.token);

    assert.equal(file.status, 200);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), replacement);
  });

  it("rejects unsupported file types", async () => {
    const content = await createDraft();

    const res = await upload(content._id, Buffer.from("test"), "text/plain", "test.txt");

    assert.equal(res.status, 400);
  });

  it("rejects a fake PDF", async () => {
    const content = await createDraft();

    const res = await upload(content._id, Buffer.from("not a PDF"), "application/pdf", "fake.pdf");

    assert.equal(res.status, 400);
  });

  it("rejects uploads larger than 20 MB", async () => {
    const content = await createDraft();

    const res = await upload(
      content._id,
      Buffer.alloc(20 * 1024 * 1024 + 1),
      "video/mp4",
      "large.mp4",
    );

    assert.equal(res.status, 413);
  });

  it("does not allow parents to upload media", async () => {
    const content = await createDraft();

    const res = await upload(content._id, pdf, "application/pdf", "lesson.pdf", parent.token);

    assert.equal(res.status, 403);
  });

  it("hides draft media from parents", async () => {
    const content = await createDraft();

    await uploadPdf(content._id);

    assert.equal((await download(content._id, parent.token)).status, 404);

    assert.equal((await download(content._id, reviewer.token)).status, 200);
  });

  it("requires authentication to retrieve media", async () => {
    const content = await createDraft();

    assert.equal((await download(content._id)).status, 401);
  });

  it("allows parents to retrieve published media", async () => {
    const content = await createDraft();

    await uploadPdf(content._id);

    assert.equal((await publish(content._id)).status, 200);

    assert.equal((await download(content._id, parent.token)).status, 200);
  });

  it("does not replace published media directly", async () => {
    const content = await createDraft();

    await uploadPdf(content._id);

    assert.equal((await publish(content._id)).status, 200);

    const res = await upload(content._id, pdf, "application/pdf", "lesson.pdf");

    assert.equal(res.status, 409);
  });

  it("preserves learning material in a new version", async () => {
    const content = await createDraft({
      material: slidesMaterial,
    });

    assert.equal((await publish(content._id)).status, 200);

    const res = await newVersion(content._id);

    assert.equal(res.status, 201);
    assert.deepEqual(res.json.content.material, slidesMaterial);
  });

  it("preserves published media when a draft version replaces it", async () => {
    const content = await createDraft();

    await uploadPdf(content._id);

    assert.equal((await publish(content._id)).status, 200);

    const res = await newVersion(content._id);

    assert.equal(res.status, 201);

    const draft = res.json.content;

    const replacement = Buffer.from("%PDF-1.4\nNew version\n%%EOF");

    const updated = await upload(draft._id, replacement, "application/pdf", "updated.pdf");

    assert.equal(updated.status, 200);

    const original = await download(content._id, parent.token);
    const revised = await download(draft._id, admin.token);

    assert.equal(original.status, 200);
    assert.equal(revised.status, 200);

    assert.deepEqual(Buffer.from(await original.arrayBuffer()), pdf);

    assert.deepEqual(Buffer.from(await revised.arrayBuffer()), replacement);
  });

  it("archives text content", async () => {
    const content = await createDraft({
      material: textMaterial,
    });

    const res = await archive(content._id);

    assert.equal(res.status, 200);
    assert.equal(res.json.content.status, "archived");
  });

  it("archives published media and hides it from parents", async () => {
    const content = await createDraft();

    await uploadPdf(content._id);

    assert.equal((await publish(content._id)).status, 200);

    const res = await archive(content._id);

    assert.equal(res.status, 200);
    assert.equal(res.json.content.status, "archived");

    assert.equal((await download(content._id, parent.token)).status, 404);

    assert.equal((await download(content._id, admin.token)).status, 200);
  });

  it("does not allow parents to archive content", async () => {
    const content = await createDraft();

    const res = await archive(content._id, parent.token);

    assert.equal(res.status, 403);
  });

  it("does not allow reviewers to archive content", async () => {
    const content = await createDraft();

    const res = await archive(content._id, reviewer.token);

    assert.equal(res.status, 403);
  });

  it("returns 404 when content has no media", async () => {
    const content = await createDraft({
      material: textMaterial,
    });

    assert.equal((await download(content._id, admin.token)).status, 404);
  });

  it("publishes independent challenges", async () => {
    const content = await createDraft({
      type: "activity",
      material: challengeMaterial,
    });

    assert.equal((await publish(content._id)).status, 200);

    const res = await api(`/content/${content._id}`, {
      token: parent.token,
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.json.content.material, challengeMaterial);
  });

  it("publishes slides", async () => {
    const content = await createDraft({
      material: slidesMaterial,
    });

    assert.equal((await publish(content._id)).status, 200);

    const res = await api(`/content/${content._id}`, {
      token: parent.token,
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.json.content.material, slidesMaterial);
  });

  it("enforces family ownership and age restrictions on media", async () => {
    const child = await createChild(parent.token);

    const stranger = await registerParent();
    const strangersChild = await createChild(stranger.token);

    const content = await createDraft();

    await uploadPdf(content._id);
    assert.equal((await publish(content._id)).status, 200);

    const media = `/content/${content._id}/media`;

    const get = (childId, token = parent.token) =>
      fetch(apiUrl(`${media}?childId=${childId}`), {
        headers: { authorization: `Bearer ${token}` },
      });

    assert.equal((await get(child._id)).status, 200);
    assert.equal((await get(strangersChild._id)).status, 404);
    assert.equal((await get("invalid-id")).status, 400);
    assert.equal((await get(child._id, admin.token)).status, 400);

    const youngerContent = await createDraft({
      ageBand: "6-8",
    });

    await uploadPdf(youngerContent._id);
    assert.equal((await publish(youngerContent._id)).status, 200);

    const wrongAge = await fetch(
      apiUrl(`/content/${youngerContent._id}/media?childId=${child._id}`),
      {
        headers: { authorization: `Bearer ${parent.token}` },
      },
    );

    assert.equal(wrongAge.status, 404);
  });
});
