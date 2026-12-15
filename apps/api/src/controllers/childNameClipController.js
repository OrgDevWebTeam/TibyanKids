// GET /children/:id/name-clip?language=ar|en: the pet's welcome with the child's name, for the Quran
// planet. A missing clip is made in the background, for the next visit.
import AppError from "../utils/AppError.js";
import { NAME_CLIP_LANGUAGES, makeNameClips, readNameClip } from "../utils/childNameClips.js";
import { findMyChild } from "../utils/findMyChild.js";

export async function getNameClip(req, res) {
  const child = await findMyChild(req);
  // Like the picture: only an active child (with consent) has one
  if (!child || child.status !== "active" || !NAME_CLIP_LANGUAGES.includes(req.query.language)) {
    throw new AppError(404, "No name clip");
  }

  const audio = await readNameClip(child._id, req.query.language);
  if (!audio) {
    makeNameClips(req.app.locals.voiceClient, child._id);
    throw new AppError(404, "No name clip");
  }

  res.type("audio/wav").send(audio);
}
