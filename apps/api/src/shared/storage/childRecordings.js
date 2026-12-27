import AudioRecording from "../../features/quran/models/AudioRecording.js";
import { createHash } from "node:crypto";
import Child from "../../features/children/models/Child.js";
import config from "../settings/env.js";
import { createAudioCipher } from "./audioCipher.js";
import { audioExpiryFor } from "./audioExpiry.js";
import { createAudioStorage } from "./audioStorage.js";
import { createLocalObjectStore } from "./localObjectStore.js";
import { createS3ObjectStore } from "./s3ObjectStore.js";
import { createAudioTokens } from "../security/audioToken.js";

// New recordings are kept only when a retention time is set
export const keepsRecordings = config.audioRetentionDays > 0;

// Where the encrypted files are: a bucket (AUDIO_STORE=s3), or the folder AUDIO_DIR on this server
const store =
  config.audioStore === "s3"
    ? createS3ObjectStore({
        bucket: config.audioS3Bucket,
        region: config.audioS3Region,
        endpoint: config.audioS3Endpoint,
      })
    : createLocalObjectStore(config.audioDir);

// Where the app keeps recordings. Without a cipher it can still delete old ones.
export const audioStorage = createAudioStorage({
  store,
  cipher: keepsRecordings ? createAudioCipher(config.audioEncryptionKey) : null,
});

// Permission to listen, or null when recordings are not kept
export const audioTokens = keepsRecordings
  ? createAudioTokens({
      secret: config.audioTokenSecret,
      lifetimeSeconds: config.audioLinkSeconds,
    })
  : null;

/** The SHA-256 of a recording, as hex. */
export const sha256Of = (buffer) => createHash("sha256").update(buffer).digest("hex");

// Only a try the teacher may have to review can be kept (Mohammad and Qussai, 2026-12-17): one
// the model was not sure about, or a wrong one (the last of them goes to the teacher after the
// retry limit). A correct try is never kept. When the session ends, those that did not become a
// review are deleted (dropUnreviewedRecordings).
export const KEPT_DECISIONS = ["uncertain", "error"];

// Keeps the recording of a saved attempt, and says whether it did. A failure is logged, not thrown:
// the child still gets the result.
export async function keepRecording(attempt, file) {
  if (!keepsRecordings || !KEPT_DECISIONS.includes(attempt.result?.decision)) return false;

  let storageKey;
  try {
    storageKey = await audioStorage.save(file.buffer);
    await AudioRecording.create({
      familyId: attempt.familyId,
      childId: attempt.childId,
      attemptId: attempt._id,
      storageKey,
      contentType: file.mimetype,
      bytes: file.buffer.length,
      sha256: sha256Of(file.buffer),
      expiresAt: audioExpiryFor(attempt.createdAt, config.audioRetentionDays),
    });

    // Last on purpose: consent may have been withdrawn, or the child archived, in the meantime
    if (!(await Child.exists({ _id: attempt.childId, status: "active" }))) {
      throw new Error("The child is no longer active");
    }
    return true;
  } catch (error) {
    logFailure("not kept", attempt, error);
    if (storageKey) await undo(attempt, storageKey);
    return false;
  }
}

// Removes what was saved before something went wrong
async function undo(attempt, storageKey) {
  try {
    // The file first: if this fails, the record still says when it must be deleted
    await audioStorage.remove(storageKey);
    await AudioRecording.deleteOne({ storageKey });
  } catch (error) {
    logFailure("not removed", attempt, error);
  }
}

// Only the kind of error: its message can contain the name of the file
function logFailure(what, attempt, error) {
  console.error(`Recording ${what} for attempt ${attempt._id}: ${error.code ?? error.name}`);
}
