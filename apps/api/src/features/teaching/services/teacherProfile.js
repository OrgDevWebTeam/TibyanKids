// How a teacher's profile is shown (FE-08), the same for the teacher and for a parent. The name
// comes from the user, so it is kept in one place.
import TeacherProfile from "../models/TeacherProfile.js";
import { AGE_BANDS } from "../../../shared/constants.js";

const showExperience = ({ title, organization, location, from, to, current, taught }) => ({
  title,
  organization,
  location,
  from,
  to,
  current,
  taught,
});
const showQualification = ({ name, institution, year }) => ({ name, institution, year });

// What a teacher's card shows before the whole profile is opened
const showSummary = (profile) => ({
  honorific: profile?.honorific ?? null,
  city: profile?.city ?? "",
  country: profile?.country ?? null,
  // The youngest first
  ageBands: AGE_BANDS.filter((band) => profile?.ageBands?.includes(band)),
  nationality: profile?.nationality ?? null,
  yearsOfExperience: profile?.yearsOfExperience ?? null,
  subjects: profile?.subjects ?? [],
  // Never the file name. The query must ask for photoKey.
  hasPhoto: Boolean(profile?.photoKey),
});

/**
 * The short details of several teachers, read once: a function that gives one teacher's by id.
 * Empty fields for a teacher who saved no profile yet.
 */
export async function profileSummaries(teacherIds) {
  const profiles = await TeacherProfile.find({ teacherId: { $in: teacherIds } })
    .select(
      "teacherId honorific nationality city country ageBands yearsOfExperience subjects photoKey",
    )
    .lean();
  const byTeacher = new Map(profiles.map((profile) => [String(profile.teacherId), profile]));
  return (teacherId) => showSummary(byTeacher.get(String(teacherId)));
}

/** The profile of `teacher` (a user with `_id` and `name`). Empty fields if none is saved yet. */
export async function showProfile(teacher) {
  const profile = await TeacherProfile.findOne({ teacherId: teacher._id })
    .select("+photoKey")
    .lean();
  return {
    id: teacher._id,
    name: teacher.name ?? null,
    ...showSummary(profile),
    background: profile?.background ?? "",
    teaches: { quran: profile?.teaches?.quran ?? "", arabic: profile?.teaches?.arabic ?? "" },
    experiences: (profile?.experiences ?? []).map(showExperience),
    qualifications: (profile?.qualifications ?? []).map(showQualification),
    updatedAt: profile?.updatedAt ?? null,
  };
}
