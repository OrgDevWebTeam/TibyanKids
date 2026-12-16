import { type ApiResult, apiRequest } from "@/lib/api/client";

// The teacher profile (FE-08, Mousa's contract `docs/contracts/teacher-profile.md`, v1.2): the
// teacher fills it in, and a parent reads it before booking, with the soonest time their child
// could book. One PUT saves the whole profile, lists included; any other field is refused.
// It lives here, not in a feature, because the teacher's pages and the parent's booking both use it.

export type Subject = "quran" | "arabic";

export type Experience = {
  title: string;
  /** The school or organisation. */
  organization: string;
  /** "Amman, Jordan", or "". */
  location: string;
  /** "YYYY-MM". */
  from: string;
  /** "YYYY-MM", or null while it is current. */
  to: string | null;
  current: boolean;
  /** What the teacher taught there, or "". */
  taught: string;
};

export type Qualification = {
  name: string;
  institution: string;
  year: number;
  /** What it qualifies the teacher to teach: at least one. */
  subjects: Subject[];
};

/** What the teacher can change. */
export type ProfileFields = {
  /** Saved on the teacher's account. */
  name: string;
  /** ISO 3166-1 two-letter code, or null. */
  nationality: string | null;
  /** Whole years, or null. */
  yearsOfExperience: number | null;
  subjects: Subject[];
  experiences: Experience[];
  qualifications: Qualification[];
};

export type TeacherProfile = Omit<ProfileFields, "name"> & {
  id: string;
  /** null when the teacher's account has no name. */
  name: string | null;
  hasPhoto: boolean;
  /** The last save, or null before the first one. */
  updatedAt: string | null;
};

/** The soonest weekly time a child could book; weekday and start in the slot's time zone. */
export type NextFreeSlot = {
  weekday: number;
  start: string;
  timeZone: string;
  date: string;
  startsAt: string;
};

/** What a parent reads. */
export type ParentTeacherProfile = TeacherProfile & { nextFreeSlot: NextFreeSlot | null };

/** The limits the API checks (`PROFILE_LIMITS` and the name's), so the form can say so first. */
export const PROFILE_LIMITS = {
  name: 80,
  itemText: 100,
  taught: 200,
  items: 20,
  maxYears: 60,
  earliestYear: 1950,
} as const;

/** The teacher's own profile, with empty fields before the first save (GET /teacher/profile). */
export async function getMyProfile(token: string): Promise<ApiResult<TeacherProfile>> {
  const result = await apiRequest<{ profile: TeacherProfile }>("/api/v1/teacher/profile", {
    token,
  });
  return result.ok ? { ok: true, data: result.data.profile } : result;
}

/** Saves the whole profile: a field left out is saved empty (PUT /teacher/profile). */
export async function saveMyProfile(
  token: string,
  fields: ProfileFields,
): Promise<ApiResult<TeacherProfile>> {
  const result = await apiRequest<{ profile: TeacherProfile }>("/api/v1/teacher/profile", {
    method: "PUT",
    token,
    body: fields,
  });
  return result.ok ? { ok: true, data: result.data.profile } : result;
}

/** One of the child's assigned teachers (GET /children/:id/teachers/:teacherId/profile). */
export async function getChildTeacherProfile(
  token: string,
  childId: string,
  teacherId: string,
): Promise<ApiResult<ParentTeacherProfile>> {
  const result = await apiRequest<{ teacher: ParentTeacherProfile }>(
    `/api/v1/children/${encodeURIComponent(childId)}/teachers/${encodeURIComponent(teacherId)}/profile`,
    { token },
  );
  return result.ok ? { ok: true, data: result.data.teacher } : result;
}

/** The fields to send, from a profile read back. */
export function editableFields(profile: TeacherProfile): ProfileFields {
  const { name, nationality, yearsOfExperience, subjects, experiences, qualifications } = profile;
  return {
    name: name ?? "",
    nationality,
    yearsOfExperience,
    subjects,
    experiences,
    qualifications,
  };
}
