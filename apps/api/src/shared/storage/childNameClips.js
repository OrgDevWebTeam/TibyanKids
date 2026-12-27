// The pet's welcome with the child's name, one clip per language. The voice service makes them in
// the background when a child is added or renamed, and again when the Quran planet asks for one that
// is missing. They are kept encrypted in the photo store, and deleted with the child's picture.
import Child from "../../features/children/models/Child.js";
import config from "../settings/env.js";
import { canSay } from "../clients/nameLetters.js";
import { childPhotos } from "./childPhotos.js";

export const NAME_CLIP_LANGUAGES = ["ar", "en"];

// The children whose clips are being made now, and those renamed meanwhile (made once more after)
const making = new Set();
const again = new Set();

/**
 * Makes the clips this child is missing. voiceClient: app.locals.voiceClient (null: name clips
 * are off). Never without the photo key: a clip is kept only encrypted. It never throws, so it can
 * run without anyone waiting for it.
 */
export async function makeNameClips(voiceClient, childId) {
  const id = String(childId);
  if (!voiceClient || !config.photoEncryptionKey) return;
  if (making.has(id)) {
    again.add(id);
    return;
  }

  making.add(id);
  try {
    await makeMissing(voiceClient, id);
  } catch (error) {
    console.error(`Name clip failed for child ${id}: ${error.code ?? error.name}`);
  } finally {
    making.delete(id);
  }
  if (again.delete(id)) await makeNameClips(voiceClient, id);
}

async function makeMissing(voiceClient, childId) {
  const child = await Child.findById(childId).select("+nameClips").lean();
  if (!child || child.status === "archived") return;
  const made = new Set((child.nameClips ?? []).map((clip) => clip.language));

  for (const language of NAME_CLIP_LANGUAGES) {
    if (made.has(language) || !canSay(child.name, language)) continue;
    const audio = await voiceClient.welcome(child.name.trim(), language);
    if (!audio) continue;

    const key = await childPhotos.save(audio);
    // Kept only if the child still has the name that was said, and no other clip came first
    const saved = await Child.updateOne(
      {
        _id: childId,
        name: child.name,
        status: { $ne: "archived" },
        "nameClips.language": { $ne: language },
      },
      { $push: { nameClips: { language, key } } },
    );
    if (saved.modifiedCount === 0) await childPhotos.remove(key);
  }
}

/** The clip of this language, or null when there is none. */
export async function readNameClip(childId, language) {
  const child = await Child.findById(childId).select("+nameClips").lean();
  const clip = child?.nameClips?.find((one) => one.language === language);
  return clip ? childPhotos.read(clip.key) : null;
}

/** Deletes the child's name clips. Throws if a file cannot be removed. */
export async function removeNameClips(childId) {
  const child = await Child.findById(childId).select("+nameClips").lean();
  for (const { key } of child?.nameClips ?? []) {
    // The file first: if this fails, we still know its name and can try again
    await childPhotos.remove(key);
    await Child.updateOne({ _id: childId }, { $pull: { nameClips: { key } } });
  }
}

/** The same, for after another action has already succeeded: a failure is logged, not thrown. */
export async function discardNameClips(childId) {
  try {
    await removeNameClips(childId);
  } catch (error) {
    console.error(`Name clip removal failed for child ${childId}: ${error.code ?? error.name}`);
  }
}
