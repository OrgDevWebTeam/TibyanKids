// The pet's voice of the content admin's Arabic words and sentences (docs/contracts/arabic-voice.md).
// The voice service makes TAKES takes of the text, each with its own seed, and new seeds when asked
// again; the AI's reading check (the one for children) marks the takes it hears the text in; the
// content admin listens and approves one. The approved
// clip is what children hear, and the item reaches them (src/features/arabic/services/arabicContent.js).
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import config from "../../../shared/settings/env.js";
import ArabicItem from "../models/ArabicItem.js";
import { loadArabicContent } from "../services/arabicContent.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { MAX_SEED } from "../validation/arabicItemValidation.js";

export const TAKES = 4;
const SPOKEN = { word: "word", sentence: "sentence" };
const WAV_HEADERS = { "Content-Type": "audio/wav", "Cross-Origin-Resource-Policy": "cross-origin" };

const takeFile = (code, seed) => `${code}-TAKE-${seed}.wav`;

/** The admin's word or sentence in the address, and its text; else a 404. */
async function spokenItem(req) {
  const item = await ArabicItem.findOne({ code: String(req.params.code) }).lean();
  if (!item || !SPOKEN[item.kind]) throw new AppError(404, "Not one of your words or sentences");
  return { item, text: item.content[SPOKEN[item.kind]] };
}

/** The takes as the content admin sees them, for the item's text as it is now. */
const showTakes = (item, text) =>
  item.takesText === text
    ? item.takes.map(({ seed, heardRight }) => ({
        seed,
        heardRight,
        audioUrl: `/api/v1/content/arabic-items/${item.code}/voice-takes/${seed}`,
      }))
    : [];

/** Whether the AI's reading check hears the text in the take: true, false, or null (no answer). */
async function heardIn(aiClient, kind, text, audio) {
  const attemptId = new mongoose.Types.ObjectId().toString();
  const sent = { attemptId, audio: { buffer: audio, mimeType: "audio/wav" } };
  const outcome =
    kind === "word"
      ? await aiClient.checkWord({ ...sent, expectedWord: text })
      : await aiClient.checkSentence({ ...sent, expectedSentence: text });
  if (outcome.kind !== "result" || outcome.result.quality !== "ok") return null;
  return outcome.result.decision === "accepted";
}

/** GET /content/arabic-items/:code/voice-takes: the takes of the item's text, if made. */
export async function listVoiceTakes(req, res) {
  const { item, text } = await spokenItem(req);
  res.status(200).json({ status: "success", text, takes: showTakes(item, text) });
}

/** The first seed of new takes: after the last takes of this text, from 1 again after MAX_SEED. */
function firstSeed(item, text) {
  if (item.takesText !== text || item.takes.length === 0) return 1;
  const next = Math.max(...item.takes.map((take) => take.seed)) + 1;
  return next + TAKES - 1 > MAX_SEED ? 1 : next;
}

/** POST /content/arabic-items/:code/voice-takes: makes new takes, and checks each one. */
export async function makeVoiceTakes(req, res) {
  const { item, text } = await spokenItem(req);
  const { takeClient, aiClient } = req.app.locals;
  if (!takeClient || !config.arabicVoiceDir)
    throw new AppError(503, "The voice service is not set up");

  await mkdir(config.arabicVoiceDir, { recursive: true });
  const takes = [];
  const first = firstSeed(item, text);
  for (let seed = first; seed < first + TAKES; seed += 1) {
    const audio = await takeClient.take(text, seed);
    if (!audio) throw new AppError(503, "The voice service is not available. Try again later");
    await writeFile(path.join(config.arabicVoiceDir, takeFile(item.code, seed)), audio);
    takes.push({ seed, heardRight: await heardIn(aiClient, item.kind, text, audio) });
  }
  const changed = await ArabicItem.findOneAndUpdate(
    { code: item.code },
    { $set: { takes, takesText: text } },
    { returnDocument: "after" },
  ).lean();
  res.status(200).json({ status: "success", text, takes: showTakes(changed, text) });
}

/** Sends a WAV file of the voice folder; a missing one is a 404. */
function sendVoice(res, next, file, cache) {
  if (!config.arabicVoiceDir) throw new AppError(404, "The voice is not available");
  res.sendFile(
    file,
    {
      root: config.arabicVoiceDir,
      dotfiles: "deny",
      headers: { ...WAV_HEADERS, "Cache-Control": cache },
    },
    (error) => {
      if (!error) return;
      if (error.code === "ENOENT" || error.status === 404) {
        if (!res.headersSent)
          res.status(404).json({ status: "fail", message: "The clip is missing" });
        return;
      }
      next(error);
    },
  );
}

/** GET /content/arabic-items/:code/voice-takes/:seed: one take, for the content admin to listen to. */
export async function playVoiceTake(req, res, next) {
  const { item, text } = await spokenItem(req);
  const seed = Number(req.params.seed);
  const take = item.takesText === text && item.takes.find((one) => one.seed === seed);
  if (!take) throw new AppError(404, "No such take");
  sendVoice(res, next, takeFile(item.code, seed), "no-store");
}

/** PUT /content/arabic-items/:code/voice: { seed }, the take children will hear. */
export async function approveVoice(req, res) {
  const { item, text } = await spokenItem(req);
  const seed = Number(req.body.seed);
  const take = item.takesText === text && item.takes.find((one) => one.seed === seed);
  if (!take) throw new AppError(404, "No such take of the item's text");
  if (!config.arabicVoiceDir) throw new AppError(503, "The voice service is not set up");

  const file = `${item.code}.wav`;
  await copyFile(
    path.join(config.arabicVoiceDir, takeFile(item.code, seed)),
    path.join(config.arabicVoiceDir, file),
  );
  const voice = { file, text, approvedAt: new Date(), approvedBy: req.user._id };
  const changed = await ArabicItem.findOneAndUpdate(
    { code: item.code },
    { $set: { voice } },
    { returnDocument: "after", runValidators: true },
  ).lean();
  await recordAudit({
    actor: req.user,
    action: "arabic_voice.approved",
    target: { type: "ArabicItem", id: changed._id },
    meta: { field: item.code, reason: `take ${seed}` },
  });
  await loadArabicContent();
  res.status(200).json({ status: "success", voice: { text, approvedAt: voice.approvedAt } });
}

/**
 * GET /arabic/voice/:code: the approved clip children hear. No sign-in, as for the letters: an
 * <audio> element cannot send one, and the clip holds no family data. Only a file name from the
 * database is served, never a name from the request.
 */
export async function playApprovedVoice(req, res, next) {
  const item = await ArabicItem.findOne({ code: String(req.params.code) })
    .select("voice")
    .lean();
  if (!item?.voice) throw new AppError(404, "Not found");
  sendVoice(res, next, item.voice.file, "public, max-age=86400");
}
