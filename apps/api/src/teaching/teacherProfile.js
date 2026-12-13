// How a teacher's profile is shown (FE-08), the same for the teacher and for a parent. The name
// comes from the user, so it is kept in one place.
import TeacherProfile from "../Models/TeacherProfile.js";

const showExperience = ({ title, organization, location, from, to, current, taught }) => ({
  title,
  organization,
  location,
  from,
  to,
  current,
  taught,
});
const showQualification = ({ name, institution, year, subjects }) => ({
  name,
  institution,
  year,
  subjects,
});

/** The profile of `teacher` (a user with `_id` and `name`). Empty fields if none is saved yet. */
export async function showProfile(teacher) {
  const profile = await TeacherProfile.findOne({ teacherId: teacher._id }).lean();
  return {
    id: teacher._id,
    name: teacher.name ?? null,
    nationality: profile?.nationality ?? null,
    yearsOfExperience: profile?.yearsOfExperience ?? null,
    subjects: profile?.subjects ?? [],
    experiences: (profile?.experiences ?? []).map(showExperience),
    qualifications: (profile?.qualifications ?? []).map(showQualification),
    updatedAt: profile?.updatedAt ?? null,
  };
}
