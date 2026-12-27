// The two recordings of a letter the content admin added: its name and its sound. Children get the
// letter once it has both (src/features/arabic/services/arabicContent.js), since they hear them and are asked which
// letter a sound is.
import ArabicItem from "../models/ArabicItem.js";
import LetterRecording, { LETTER_RECORDINGS } from "../models/LetterRecording.js";
import { showSaved } from "./arabicItemController.js";
import AppError from "../../../shared/AppError.js";

// What browsers call an audio file, and what it is played as
const TYPES = {
  "audio/mpeg": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
  "audio/mp4": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/wav": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
};

/** "name" or "sound" from the address, or a 404. */
function kindOf(req) {
  const kind = LETTER_RECORDINGS.find((one) => one === req.params.kind);
  if (!kind) throw new AppError(404, "Not found");
  return kind;
}

/** PUT /content/arabic-items/:code/recordings/:kind: the letter's recording, in place of the last. */
export async function uploadLetterRecording(req, res) {
  const kind = kindOf(req);
  const code = String(req.params.code);
  if (!(await ArabicItem.exists({ code, kind: "letter" }))) {
    throw new AppError(404, "Not one of your letters");
  }
  if (!req.file?.size) throw new AppError(400, "An audio file is required");
  const contentType = Object.hasOwn(TYPES, req.file.mimetype) ? TYPES[req.file.mimetype] : null;
  if (!contentType) throw new AppError(415, "An mp3, m4a or wav file is required");

  await LetterRecording.findOneAndUpdate(
    { code, kind },
    { $set: { contentType, audio: req.file.buffer, uploadedBy: req.user._id } },
    { upsert: true, runValidators: true },
  );
  const item = await ArabicItem.findOneAndUpdate(
    { code, kind: "letter" },
    { $set: { [`recordings.${kind}`]: new Date(), updatedBy: req.user._id } },
    { returnDocument: "after" },
  ).lean();
  // Deleted at the same moment
  if (!item) {
    await LetterRecording.deleteMany({ code });
    throw new AppError(404, "Not one of your letters");
  }
  await showSaved(req, res, 200, item, "arabic_item.saved");
}

/** Sends a letter's recording, whole or the part a player asks for (Safari always asks for one). */
export async function sendLetterRecording(req, res, code, cache) {
  const found = await LetterRecording.findOne({ code, kind: kindOf(req) }).lean();
  if (!found) throw new AppError(404, "The recording is missing");
  // A lean document holds MongoDB's own Binary
  const audio = Buffer.from(found.audio.buffer);
  res.set({
    "Content-Type": found.contentType,
    "Cache-Control": cache,
    "Accept-Ranges": "bytes",
    "Cross-Origin-Resource-Policy": "cross-origin",
  });
  const ranges = req.range(audio.length);
  if (ranges === -1) {
    return res.status(416).set("Content-Range", `bytes */${audio.length}`).end();
  }
  if (Array.isArray(ranges) && ranges.type === "bytes" && ranges.length === 1) {
    const [{ start, end }] = ranges;
    res.status(206).set("Content-Range", `bytes ${start}-${end}/${audio.length}`);
    return res.end(audio.subarray(start, end + 1));
  }
  return res.end(audio);
}

/** GET /content/arabic-items/:code/recordings/:kind: for the content admin to listen to. */
export const playLetterRecording = (req, res) =>
  sendLetterRecording(req, res, String(req.params.code), "no-store");
