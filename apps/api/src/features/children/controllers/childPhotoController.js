import Child from "../models/Child.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import AppError from "../../../shared/AppError.js";
import { childPhotos, removeChildPhoto } from "../../../shared/storage/childPhotos.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { processPhoto } from "../../../shared/storage/processPhoto.js";

// The child in the URL, only if it belongs to this parent's family
async function myChild(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  return child;
}

/** Saves the child's picture in place of the old one. */
export async function saveChildPhoto(req, res) {
  const child = await myChild(req);
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }

  const picture = await processPhoto(req.file.buffer);
  const key = await childPhotos.save(picture);

  let before;
  try {
    // Gives back the child as it was BEFORE the change, with the old file name
    before = await Child.findOneAndUpdate(
      { _id: child._id, status: "active" },
      { $set: { photoKey: key } },
    )
      .select("+photoKey")
      .lean();
  } catch (error) {
    await childPhotos.remove(key);
    throw error;
  }

  // The child stopped being active while we were working
  if (!before) {
    await childPhotos.remove(key);
    throw new AppError(403, "Active consent is required");
  }

  if (before.photoKey) await childPhotos.remove(before.photoKey);
  res.status(200).json({ status: "success" });
}

/** Sends the child's picture. */
export async function getChildPhoto(req, res) {
  const child = await myChild(req);
  // Without consent no picture is shown, even if a file could not be deleted
  if (child.status !== "active") throw new AppError(404, "This child has no picture");
  const { photoKey } = await Child.findById(child._id).select("+photoKey").lean();

  const picture = photoKey ? await childPhotos.read(photoKey) : null;
  if (!picture) throw new AppError(404, "This child has no picture");

  res.type("image/webp").send(picture);
}

/** Deletes the child's picture. */
export async function deleteChildPhoto(req, res) {
  const child = await myChild(req);
  await removeChildPhoto(child._id);
  res.status(204).end();
}
