import {
  type Experience,
  PROFILE_LIMITS,
  type ProfileFields,
  type Qualification,
  type Subject,
} from "@/lib/api/teacher-profile";

// Editing the teacher's own profile (FE-08, Figma "tibyan v2", 1 · Profile): the details, the
// experience and qualification forms, checked by the same rules as the API (Mousa's
// `teacherProfileSchema`), so the teacher sees a problem before saving. The lists change in place
// and Save changes sends the whole profile (PUT /teacher/profile).

export type { Subject };

/** The design's order of the subject chips. */
export const SUBJECTS: readonly Subject[] = ["arabic", "quran"];

/** What the experience form holds: months as "YYYY-MM", or "" while not chosen. */
export type ExperienceDraft = {
  title: string;
  organization: string;
  location: string;
  from: string;
  to: string;
  current: boolean;
  taught: string;
};

/** What the qualification form holds: the year as typed. */
export type QualificationDraft = {
  name: string;
  institution: string;
  year: string;
  subjects: Subject[];
};

/** Why a field cannot be saved yet. */
export type Problem =
  | "required"
  | "tooLong"
  | "tooLongTaught"
  | "endBeforeStart"
  | "wholeYears"
  | "year"
  | "chooseSubject";

export type ExperienceProblems = Partial<Record<keyof ExperienceDraft, Problem>>;
export type QualificationProblems = Partial<Record<keyof QualificationDraft, Problem>>;
export type DetailsProblems = Partial<Record<"name" | "yearsOfExperience", Problem>>;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const WHOLE = /^\d+$/;

export const emptyExperience = (): ExperienceDraft => ({
  title: "",
  organization: "",
  location: "",
  from: "",
  to: "",
  current: false,
  taught: "",
});

export const emptyQualification = (): QualificationDraft => ({
  name: "",
  institution: "",
  year: "",
  subjects: [],
});

export function experienceDraft(item: Experience): ExperienceDraft {
  return { ...item, to: item.to ?? "" };
}

export function qualificationDraft(item: Qualification): QualificationDraft {
  return { ...item, year: String(item.year), subjects: [...item.subjects] };
}

/** A required text of 1 to `max` letters, after trimming (`filled` in the API). */
function textProblem(value: string, max: number = PROFILE_LIMITS.itemText): Problem | undefined {
  const text = value.trim();
  if (!text) return "required";
  if (text.length > max) return "tooLong";
  return undefined;
}

/** Each field that stops the experience from being saved, and why. */
export function checkExperience(draft: ExperienceDraft): ExperienceProblems {
  const problems: ExperienceProblems = {};
  const title = textProblem(draft.title);
  if (title) problems.title = title;
  const organization = textProblem(draft.organization);
  if (organization) problems.organization = organization;
  if (draft.location.trim().length > PROFILE_LIMITS.itemText) problems.location = "tooLong";
  if (draft.taught.trim().length > PROFILE_LIMITS.taught) problems.taught = "tooLongTaught";
  if (!MONTH.test(draft.from)) problems.from = "required";
  if (!draft.current) {
    if (!MONTH.test(draft.to)) problems.to = "required";
    // "YYYY-MM" strings sort as the months do.
    else if (MONTH.test(draft.from) && draft.to < draft.from) problems.to = "endBeforeStart";
  }
  return problems;
}

/** The experience to save; only call it once `checkExperience` finds nothing. */
export function toExperience(draft: ExperienceDraft): Experience {
  return {
    title: draft.title.trim(),
    organization: draft.organization.trim(),
    location: draft.location.trim(),
    from: draft.from,
    to: draft.current ? null : draft.to,
    current: draft.current,
    taught: draft.taught.trim(),
  };
}

export function checkQualification(draft: QualificationDraft, today: Date): QualificationProblems {
  const problems: QualificationProblems = {};
  const name = textProblem(draft.name);
  if (name) problems.name = name;
  const institution = textProblem(draft.institution);
  if (institution) problems.institution = institution;
  const year = draft.year.trim();
  if (!year) problems.year = "required";
  else if (
    !WHOLE.test(year) ||
    Number(year) < PROFILE_LIMITS.earliestYear ||
    Number(year) > today.getUTCFullYear()
  )
    problems.year = "year";
  if (draft.subjects.length === 0) problems.subjects = "chooseSubject";
  return problems;
}

/** The qualification to save; only call it once `checkQualification` finds nothing. */
export function toQualification(draft: QualificationDraft): Qualification {
  return {
    name: draft.name.trim(),
    institution: draft.institution.trim(),
    year: Number(draft.year.trim()),
    subjects: SUBJECTS.filter((subject) => draft.subjects.includes(subject)),
  };
}

/** The details card: the full name is required, the years are whole and 0 to 60 when given. */
export function checkDetails(name: string, years: string): DetailsProblems {
  const problems: DetailsProblems = {};
  const nameProblem = textProblem(name, PROFILE_LIMITS.name);
  if (nameProblem) problems.name = nameProblem;
  const text = years.trim();
  if (text && (!WHOLE.test(text) || Number(text) > PROFILE_LIMITS.maxYears)) {
    problems.yearsOfExperience = "wholeYears";
  }
  return problems;
}

/** The years as typed, for the field. */
export const yearsText = (years: number | null): string => (years === null ? "" : String(years));

/** The years to save: null when left empty. Only call it once `checkDetails` finds nothing. */
export const toYears = (text: string): number | null => (text.trim() ? Number(text.trim()) : null);

/** True when the form has nothing to fix. */
export function isClean(problems: Partial<Record<string, Problem>>): boolean {
  return Object.keys(problems).length === 0;
}

/**
 * The design's order, most recent first: current posts, then the latest end, then the latest
 * start. Ties keep their order.
 */
export function byRecent(items: readonly Experience[]): Experience[] {
  const end = (item: Experience) => (item.current ? "9999-99" : (item.to ?? ""));
  return [...items].sort((a, b) => end(b).localeCompare(end(a)) || b.from.localeCompare(a.from));
}

/** Puts an item in place of the one at `index`, or adds it at the end when `index` is null. */
export function putItem<T>(items: readonly T[], index: number | null, item: T): T[] {
  if (index === null) return [...items, item];
  return items.map((old, at) => (at === index ? item : old));
}

export function removeItem<T>(items: readonly T[], index: number): T[] {
  return items.filter((_, at) => at !== index);
}

/** Turns a subject on or off, keeping the design's order. */
export function toggleSubject(chosen: readonly Subject[], subject: Subject): Subject[] {
  const next = chosen.includes(subject)
    ? chosen.filter((item) => item !== subject)
    : [...chosen, subject];
  return SUBJECTS.filter((item) => next.includes(item));
}

/** True when the form differs from what was saved, so leaving would lose something. */
export function hasChanges(saved: ProfileFields, draft: ProfileFields): boolean {
  return JSON.stringify(saved) !== JSON.stringify(draft);
}

/** How many whole years and months a post lasted, counting its first and last month. */
export function postLength(item: Experience, today: Date): { years: number; months: number } {
  const monthIndex = (text: string) => {
    const [year = 0, month = 1] = text.split("-").map(Number);
    return year * 12 + month - 1;
  };
  const end =
    item.current || !item.to
      ? today.getUTCFullYear() * 12 + today.getUTCMonth()
      : monthIndex(item.to);
  const total = Math.max(0, end - monthIndex(item.from) + 1);
  return { years: Math.floor(total / 12), months: total % 12 };
}
