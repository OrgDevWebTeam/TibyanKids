import { type ApiResult, apiRequest } from "@/lib/api/client";

// The teacher profile (FE-08, Mousa's contract `docs/contracts/teacher-profile.md`, v1.0, proposed
// 2026-12-11): the teacher fills it in, and a parent reads it before booking, with the soonest time
// their child could book. One PUT saves the whole profile, lists included. The photo comes later.
// It lives here, not in a feature, because the teacher's pages and the parent's booking both use it.

export type ProfileSubject = { subject: "quran" | "arabic"; description: string };

export type Experience = {
  title: string;
  place: string;
  /** "YYYY-MM". */
  from: string;
  /** "YYYY-MM", or null while it is current. */
  to: string | null;
  current: boolean;
};

export type Qualification = { name: string; institution: string };

/** What the teacher can change. */
export type ProfileFields = {
  city: string;
  /** ISO 3166-1 two-letter code, or null. */
  country: string | null;
  nationality: string | null;
  /** ISO 639-1 codes, at most 5. */
  languages: string[];
  subjects: ProfileSubject[];
  bio: string;
  experiences: Experience[];
  qualifications: Qualification[];
};

export type TeacherProfile = ProfileFields & {
  id: string;
  /** null when the teacher's account has no name. */
  name: string | null;
  timeZone: string;
  /** The last save, or null before the first one. */
  updatedAt: string | null;
};

/** The soonest weekly time a child could book, in the teacher's time zone. */
export type NextFreeSlot = { weekday: number; start: string; date: string; startsAt: string };

/** What a parent reads. */
export type ParentTeacherProfile = TeacherProfile & { nextFreeSlot: NextFreeSlot | null };

/** The limits the API checks (`PROFILE_LIMITS`), so the form can say so first. */
export const PROFILE_LIMITS = {
  city: 60,
  languages: 5,
  description: 300,
  bio: 1000,
  items: 20,
  itemText: 100,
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
  const { city, country, nationality, languages, subjects, bio, experiences, qualifications } =
    profile;
  return { city, country, nationality, languages, subjects, bio, experiences, qualifications };
}
