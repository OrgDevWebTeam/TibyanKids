// How a teacher's profile is shown (FE-08), the same for the teacher and for a parent. The name
// comes from the user and the time zone from the teacher's hours, so each is kept in one place.
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherProfile from "../Models/TeacherProfile.js";
import config from "../config/env.js";

const showSubject = ({ subject, description }) => ({ subject, description });
const showExperience = ({ title, place, from, to, current }) => ({
  title,
  place,
  from,
  to,
  current,
});
const showQualification = ({ name, institution }) => ({ name, institution });

/** The profile of `teacher` (a user with `_id` and `name`). Empty fields if none is saved yet. */
export async function showProfile(teacher) {
  const [profile, availability] = await Promise.all([
    TeacherProfile.findOne({ teacherId: teacher._id }).lean(),
    TeacherAvailability.findOne({ teacherId: teacher._id }).select("timeZone").lean(),
  ]);
  return {
    id: teacher._id,
    name: teacher.name ?? null,
    timeZone: availability?.timeZone ?? config.familyTimeZone,
    city: profile?.city ?? "",
    country: profile?.country ?? null,
    nationality: profile?.nationality ?? null,
    languages: profile?.languages ?? [],
    subjects: (profile?.subjects ?? []).map(showSubject),
    bio: profile?.bio ?? "",
    experiences: (profile?.experiences ?? []).map(showExperience),
    qualifications: (profile?.qualifications ?? []).map(showQualification),
    updatedAt: profile?.updatedAt ?? null,
  };
}
