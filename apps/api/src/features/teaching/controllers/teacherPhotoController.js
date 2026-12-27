// A teacher's profile picture (FE-08): the teacher saves and deletes it, and the parent of a child
// they teach sees it. Pictures are prepared and stored in the same way as the children's.
import TeacherProfile from "../models/TeacherProfile.js";
import AppError from "../../../shared/AppError.js";
import { processPhoto } from "../../../shared/storage/processPhoto.js";
import { profilePhotos } from "../../../shared/storage/profilePhotos.js";
import { bookableTeachers, myActiveChild } from "../services/bookableTeachers.js";

// The teacher has a new picture (or none) already: an old file that stays is logged, not an error
async function discard(key, teacherId) {
  try {
    await profilePhotos.remove(key);
  } catch (error) {
    console.error(`Photo removal failed for teacher ${teacherId}: ${error.message}`);
  }
}

async function sendPhoto(res, teacherId) {
  const profile = await TeacherProfile.findOne({ teacherId }).select("+photoKey").lean();
  const picture = profile?.photoKey ? await profilePhotos.read(profile.photoKey) : null;
  if (!picture) throw new AppError(404, "This teacher has no picture");
  res.type("image/webp").send(picture);
}

/** PUT /teacher/profile/photo: saves or replaces the teacher's own picture. */
export async function saveMyPhoto(req, res) {
  const key = await profilePhotos.save(await processPhoto(req.file.buffer));

  let before;
  try {
    // Gives back the profile as it was BEFORE the change, with the old file name. No timestamps:
    // `updatedAt` stays the last save of the profile itself, and null before the first one.
    before = await TeacherProfile.findOneAndUpdate(
      { teacherId: req.user._id },
      { $set: { photoKey: key } },
      { upsert: true, runValidators: true, setDefaultsOnInsert: true, timestamps: false },
    )
      .select("+photoKey")
      .lean();
  } catch (error) {
    await discard(key, req.user._id);
    throw error;
  }

  if (before?.photoKey) await discard(before.photoKey, req.user._id);
  res.status(200).json({ status: "success" });
}

/** GET /teacher/profile/photo */
export async function getMyPhoto(req, res) {
  await sendPhoto(res, req.user._id);
}

/** DELETE /teacher/profile/photo: also succeeds when there is no picture. */
export async function deleteMyPhoto(req, res) {
  const profile = await TeacherProfile.findOne({ teacherId: req.user._id })
    .select("+photoKey")
    .lean();
  if (profile?.photoKey) {
    // The file first: if this fails, we still know its name and can try again
    await profilePhotos.remove(profile.photoKey);
    await TeacherProfile.updateOne(
      { teacherId: req.user._id, photoKey: profile.photoKey },
      { $unset: { photoKey: 1 } },
      { timestamps: false },
    );
  }
  res.status(204).end();
}

/**
 * GET /children/:id/teachers/:teacherId/photo: the picture of one of the child's assigned teachers.
 * The id is only compared with the assigned teachers' ids, never put in a query.
 */
export async function getChildTeacherPhoto(req, res) {
  const child = await myActiveChild(req);
  const teacherId = String(req.params.teacherId);
  const found = (await bookableTeachers(child._id)).find(
    ({ teacher }) => String(teacher._id) === teacherId,
  );
  if (!found) throw new AppError(404, "Teacher not found");
  await sendPhoto(res, found.teacher._id);
}
