import TeacherProfile from "../models/TeacherProfile.js";
import User from "../../accounts/models/User.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { saveTeacherZone, teacherZone } from "../services/teacherZone.js";
import { showProfile } from "../services/teacherProfile.js";

// The login (authenticate) only puts the id and role on req.user, so the name is read here
const me = (req) => User.findById(req.user._id).select("name").lean();

/** GET /teacher/profile: the teacher's own profile, with empty fields if not filled in yet. */
export async function getMyProfile(req, res) {
  res.status(200).json({ status: "success", profile: await showProfile(await me(req)) });
}

/**
 * PUT /teacher/profile: saves the whole profile (lists included), checked by teacherProfileSchema
 * (unknown fields refused, every field filled). The teacher comes from the login only. The name is
 * saved on the user and the rest on the profile, together or not at all; the first save creates
 * the profile.
 */
export async function saveMyProfile(req, res) {
  // Each field by name, so only these can ever be written
  const { name, honorific, nationality, city, country, background, ageBands, teaches } = req.body;
  const { yearsOfExperience, subjects, experiences, qualifications } = req.body;
  await inTransaction(async (session) => {
    await User.updateOne(
      { _id: req.user._id },
      { $set: { name } },
      { runValidators: true, session },
    );
    await TeacherProfile.findOneAndUpdate(
      { teacherId: req.user._id },
      {
        $set: {
          honorific,
          nationality,
          city,
          country,
          background,
          ageBands,
          teaches,
          yearsOfExperience,
          subjects,
          experiences,
          qualifications,
        },
      },
      { upsert: true, runValidators: true, setDefaultsOnInsert: true, session },
    );
  });
  res.status(200).json({ status: "success", profile: await showProfile(await me(req)) });
}

/** The teacher's settings: their language, and where they are. */
async function showSettings(teacherId) {
  const [user, timeZone] = await Promise.all([
    User.findById(teacherId).select("preferences").lean(),
    teacherZone(teacherId),
  ]);
  return { locale: user?.preferences?.locale ?? "ar", timeZone };
}

/** GET /teacher/settings */
export async function getMySettings(req, res) {
  res.status(200).json({ status: "success", settings: await showSettings(req.user._id) });
}

/** PATCH /teacher/settings: saves only the settings sent, checked by teacherSettingsSchema. */
export async function saveMySettings(req, res) {
  // Each setting by name, so only these can ever be written
  const { locale, timeZone } = req.body;
  if (locale !== undefined) {
    await User.updateOne(
      { _id: req.user._id },
      { $set: { "preferences.locale": locale } },
      { runValidators: true },
    );
  }
  if (timeZone !== undefined) await saveTeacherZone(req.user._id, String(timeZone));
  res.status(200).json({ status: "success", settings: await showSettings(req.user._id) });
}
