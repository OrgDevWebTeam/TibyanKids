import { type ApiResult, apiRequest } from "@/lib/api/client";

// The teacher profile (FE-08, Mousa's contract `docs/contracts/teacher-profile.md`, v1.2): the
// teacher fills it in, and a parent reads it before booking, with the soonest time their child
// could book. One PUT saves the whole profile, lists included; any other field is refused.
// It lives here, not in a feature, because the teacher's pages and the parent's booking both use it.

export type Subject = "quran" | "arabic";

/** The ages the API knows, youngest first. */
export const AGE_BANDS = ["6-8", "9-11", "12-14"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

/** How families call the teacher, or null when they have not said. */
export type Honorific = "ustadh" | "ustadha";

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
};

/** What the teacher can change. */
export type ProfileFields = {
  /** Saved on the teacher's account. */
  name: string;
  honorific: Honorific | null;
  /** ISO 3166-1 two-letter code, or null. */
  nationality: string | null;
  /** Where the teacher lives: the city, or "", and the country's code, or null. */
  city: string;
  country: string | null;
  /** The teacher about themselves, or "". */
  background: string;
  /** The ages they teach, youngest first. */
  ageBands: AgeBand[];
  /** What they teach in each subject on Tibyan, or "". */
  teaches: Record<Subject, string>;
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
  background: 500,
  teaches: 200,
  items: 20,
  maxYears: 60,
  earliestYear: 1950,
} as const;

/** What a teacher who saved their profile before these fields were added has in them. */
const NEW_FIELDS = {
  honorific: null,
  city: "",
  country: null,
  background: "",
  ageBands: [],
  teaches: { quran: "", arabic: "" },
};

/** The teacher's own profile, with empty fields before the first save (GET /teacher/profile). */
export async function getMyProfile(token: string): Promise<ApiResult<TeacherProfile>> {
  const result = await apiRequest<{ profile: TeacherProfile }>("/api/v1/teacher/profile", {
    token,
  });
  return result.ok ? { ok: true, data: { ...NEW_FIELDS, ...result.data.profile } } : result;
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
  return result.ok ? { ok: true, data: { ...NEW_FIELDS, ...result.data.profile } } : result;
}

/**
 * A teacher the child can book (GET /children/:id/teachers/:teacherId/profile), or any teacher for a
 * family with no child yet (GET /families/me/teachers/:teacherId/profile).
 */
export async function getChildTeacherProfile(
  token: string,
  childId: string | undefined,
  teacherId: string,
): Promise<ApiResult<ParentTeacherProfile>> {
  const owner = childId ? `children/${encodeURIComponent(childId)}` : "families/me";
  const result = await apiRequest<{ teacher: ParentTeacherProfile }>(
    `/api/v1/${owner}/teachers/${encodeURIComponent(teacherId)}/profile`,
    { token },
  );
  return result.ok ? { ok: true, data: { ...NEW_FIELDS, ...result.data.teacher } } : result;
}

/** The fields to send, from a profile read back. */
export function editableFields(profile: TeacherProfile): ProfileFields {
  const { name, honorific, nationality, city, country, background, ageBands, teaches } = profile;
  const { yearsOfExperience, subjects, experiences, qualifications } = profile;
  return {
    name: name ?? "",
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
  };
}
