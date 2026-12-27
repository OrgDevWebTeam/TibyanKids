// The pet's voice of the content admin's Arabic words and sentences (docs/contracts/arabic-voice.md):
// takes made and checked, one approved, and the item reaching children with its clip. Its own file,
// because ARABIC_VOICE_DIR is read once when the API starts.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = mkdtempSync(path.join(tmpdir(), "arabic-voice-"));
process.env.ARABIC_VOICE_DIR = folder;
const { startTestApp, stopTestApp, api, apiUrl, makeStaff } = await import("../../helpers/api.js");
const { default: ArabicItem } = await import("../../../src/features/arabic/models/ArabicItem.js");
const { default: AuditEvent } = await import("../../../src/shared/models/AuditEvent.js");
const { loadArabicContent } =
  await import("../../../src/features/arabic/services/arabicContent.js");
const { findItem, itemsForApp } =
  await import("../../../src/features/arabic/services/arabicItems.js");

const WORD = { word: "سَمَك", meaning: { ar: "يعيش في الماء", en: "fish" } };

describe("the voice of Arabic items", () => {
  let app;
  let admin;
  let code;
  let checked;
  let heard;
  let voiceDown;

  const makeTakes = () =>
    api(`/content/arabic-items/${code}/voice-takes`, { method: "POST", token: admin.token });
  const approve = (seed) =>
    api(`/content/arabic-items/${code}/voice`, {
      method: "PUT",
      token: admin.token,
      body: { seed },
    });
  const listen = (url, token = admin.token) =>
    fetch(apiUrl(url.replace("/api/v1", "")), { headers: { authorization: `Bearer ${token}` } });

  before(async () => {
    await startTestApp();
    ({ default: app } = await import("../../../src/app.js"));
    app.locals.takeClient = {
      async take(text, seed) {
        return voiceDown ? null : Buffer.from(`RIFF ${text} ${seed}`);
      },
    };
    app.locals.aiClient = {
      async checkWord({ attemptId, expectedWord, audio }) {
        checked.push({ expectedWord, audio: audio.buffer.toString() });
        const seed = Number(audio.buffer.toString().split(" ").at(-1));
        if (heard[seed] === undefined) return { kind: "fallback", result: {} };
        const decision = heard[seed] ? "accepted" : "uncertain";
        return { kind: "result", result: { attemptId, decision, quality: "ok", findings: [] } };
      },
    };
    admin = await makeStaff("content_admin");
  });
  after(async () => {
    await stopTestApp();
    rmSync(folder, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await ArabicItem.deleteMany({});
    await loadArabicContent();
    checked = [];
    heard = { 1: false, 2: true, 3: true };
    voiceDown = false;
    const made = await api("/content/arabic-items", {
      method: "POST",
      token: admin.token,
      body: { kind: "word", content: WORD },
    });
    code = made.json.item.code;
  });

  it("makes four takes and marks those the reading check hears the word in", async () => {
    const res = await makeTakes();
    assert.equal(res.status, 200);
    assert.equal(res.json.text, WORD.word);
    assert.deepEqual(
      res.json.takes.map(({ seed, heardRight }) => [seed, heardRight]),
      [
        [1, false],
        [2, true],
        [3, true],
        [4, null],
      ],
    );
    assert.equal(checked.length, 4);
    assert.equal(checked[0].expectedWord, WORD.word);

    const take = await listen(res.json.takes[1].audioUrl);
    assert.equal(take.status, 200);
    assert.equal(take.headers.get("content-type"), "audio/wav");
    assert.equal(await take.text(), `RIFF ${WORD.word} 2`);
    assert.equal(
      (await fetch(apiUrl(res.json.takes[1].audioUrl.replace("/api/v1", "")))).status,
      401,
    );
  });

  it("gives children the word with the approved take", async () => {
    await makeTakes();
    assert.equal(findItem("words", code), undefined);
    const res = await approve(3);
    assert.equal(res.status, 200);
    assert.equal(res.json.voice.text, WORD.word);
    assert.equal(readFileSync(path.join(folder, `${code}.wav`), "utf8"), `RIFF ${WORD.word} 3`);

    const word = itemsForApp("words").find((one) => one.code === code);
    assert.equal(word.voiceUrl, `/api/v1/arabic/voice/${code}`);
    const clip = await fetch(apiUrl(`/arabic/voice/${code}`));
    assert.equal(clip.status, 200);
    assert.equal(await clip.text(), `RIFF ${WORD.word} 3`);
    assert.equal(itemsForApp("words").find((one) => one.code === "W-BAYT").voiceUrl, undefined);

    const audit = await AuditEvent.findOne({ action: "arabic_voice.approved" }).lean();
    assert.deepEqual([audit.meta.field, audit.meta.reason], [code, "take 3"]);
  });

  it("makes takes with new seeds when asked again", async () => {
    await makeTakes();
    const again = await makeTakes();
    assert.deepEqual(
      again.json.takes.map(({ seed }) => seed),
      [5, 6, 7, 8],
    );
    assert.equal((await approve(1)).status, 404);
    assert.equal((await approve(6)).status, 200);
  });

  it("forgets the takes of an old text", async () => {
    await makeTakes();
    await api(`/content/arabic-items/${code}`, {
      method: "PUT",
      token: admin.token,
      body: { content: { ...WORD, word: "قَمَر" } },
    });
    const res = await api(`/content/arabic-items/${code}/voice-takes`, { token: admin.token });
    assert.deepEqual([res.json.text, res.json.takes], ["قَمَر", []]);
    assert.equal((await approve(2)).status, 404);
  });

  it("says so when the voice service is down", async () => {
    voiceDown = true;
    assert.equal((await makeTakes()).status, 503);
    assert.equal((await approve(1)).status, 404);
  });

  it("has no voice for a letter question, and no clip before one is approved", async () => {
    const question = await api("/content/arabic-items", {
      method: "POST",
      token: admin.token,
      body: {
        kind: "letterQuestion",
        content: {
          letterCode: "L-BA",
          prompt: { ar: "أين النقطة؟", en: "Where is the dot?" },
          choices: [
            { id: "a", ar: "تحت", en: "Below" },
            { id: "b", ar: "فوق", en: "Above" },
          ],
          answer: "a",
        },
      },
    });
    const qCode = question.json.item.code;
    const takes = await api(`/content/arabic-items/${qCode}/voice-takes`, {
      method: "POST",
      token: admin.token,
    });
    assert.equal(takes.status, 404);
    assert.equal((await fetch(apiUrl(`/arabic/voice/${code}`))).status, 404);
  });
});
