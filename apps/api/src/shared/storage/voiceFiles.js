// The voice of a message or of a teacher's review: kept, shown and played the same way everywhere
import config from "../settings/env.js";
import AppError from "../AppError.js";
import { audioExpiryFor } from "./audioExpiry.js";
import { audioTypeOf } from "./audioType.js";
import { audioStorage, keepsRecordings, sha256Of } from "./childRecordings.js";

/** Encrypts and stores the sound. Gives back what the record keeps about it. */
export async function keepVoice(file) {
  if (!keepsRecordings) throw new AppError(503, "Voice messages are not available");
  const contentType = audioTypeOf(file.buffer);
  if (!contentType) throw new AppError(400, "This file is not a voice recording");
  return {
    storageKey: await audioStorage.save(file.buffer),
    contentType,
    bytes: file.buffer.length,
    sha256: sha256Of(file.buffer),
    expiresAt: audioExpiryFor(new Date(), config.audioRetentionDays),
  };
}

/** Removes a file no record points to. If this fails too, the hourly cleanup finds it. */
export const dropVoiceFile = (voice) => audioStorage.remove(voice.storageKey).catch(() => {});

/** What the app is told about a voice, or null when there is none. Never the file's name. */
export const voiceView = (voice) =>
  voice
    ? {
        // False once the file was deleted on its date
        available: !voice.removedAt && voice.expiresAt > new Date(),
        contentType: voice.contentType,
        bytes: voice.bytes,
        expiresAt: voice.expiresAt,
      }
    : null;

/** For a query: the voices that can still be played, with what playVoiceOf needs. */
export const PLAYABLE_VOICE = () => ({ "voice.expiresAt": { $gt: new Date() } });
export const VOICE_FILE = "+voice.storageKey +voice.sha256";

/** Sends the sound of a record found with PLAYABLE_VOICE and VOICE_FILE, or answers 404. */
export async function sendVoice(res, record) {
  const notFound = () => new AppError(404, "Voice message not found");
  if (!keepsRecordings || !record?.voice?.storageKey) throw notFound();
  const audio = await audioStorage.read(record.voice.storageKey);
  // A damaged or replaced file is never played
  if (!audio || sha256Of(audio) !== record.voice.sha256) throw notFound();
  res.set("Content-Type", record.voice.contentType);
  res.send(audio);
}
