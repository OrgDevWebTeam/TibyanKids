import {
  AGE_BANDS,
  type AgeBand,
  type Experience,
  PROFILE_LIMITS,
  type ProfileFields,
  type Qualification,
  type Subject,
} from "@/shared/api/teacher-profile";

// Editing the teacher's own profile (FE-08, Figma "tibyan v2", 1 · Profile): the details, the
// experience and qualification forms, checked by the same rules as the API (Mousa's
// `teacherProfileSchema`), so the teacher sees a problem before saving. The lists change in place
// and Save changes sends the whole profile (PUT /teacher/profile).

export type { Subject };
export { postLength } from "@/shared/i18n/profile-format";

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
};

/** Why a field cannot be saved yet. */
export type Problem =
  | "required"
  | "tooLong"
  | "tooLongTaught"
  | "endBeforeStart"
  | "wholeYears"
  | "year"
  | "chooseAges";

export type ExperienceProblems = Partial<Record<keyof ExperienceDraft, Problem>>;
export type QualificationProblems = Partial<Record<keyof QualificationDraft, Problem>>;
export type DetailsProblems = Partial<Record<"name" | "yearsOfExperience" | "ageBands", Problem>>;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const WHOLE = /^\d+$/;

/** A job with nothing written. */
export const emptyExperience = (): ExperienceDraft => ({
  title: "",
  organization: "",
  location: "",
  from: "",
  to: "",
  current: false,
  taught: "",
});

/** A qualification with nothing written. */
export const emptyQualification = (): QualificationDraft => ({
  name: "",
  institution: "",
  year: "",
});

/** A job as the form shows it. */
export function experienceDraft(item: Experience): ExperienceDraft {
  return { ...item, to: item.to ?? "" };
}

/** A qualification as the form shows it. */
export function qualificationDraft(item: Qualification): QualificationDraft {
  return { ...item, year: String(item.year) };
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

/** What is wrong with a qualification. */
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
  return problems;
}

/** The qualification to save; only call it once `checkQualification` finds nothing. */
export function toQualification(draft: QualificationDraft): Qualification {
  return {
    name: draft.name.trim(),
    institution: draft.institution.trim(),
    year: Number(draft.year.trim()),
  };
}

/** What is wrong with the teacher's details. */
export function checkDetails(
  name: string,
  years: string,
  ageBands?: readonly AgeBand[],
): DetailsProblems {
  const problems: DetailsProblems = {};
  const nameProblem = textProblem(name, PROFILE_LIMITS.name);
  if (nameProblem) problems.name = nameProblem;
  const text = years.trim();
  if (text && (!WHOLE.test(text) || Number(text) > PROFILE_LIMITS.maxYears)) {
    problems.yearsOfExperience = "wholeYears";
  }
  if (ageBands?.length === 0) problems.ageBands = "chooseAges";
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

/** The most recent first: current jobs, then by their end and start. */
export function byRecent(items: readonly Experience[]): Experience[] {
  const end = (item: Experience) => (item.current ? "9999-99" : (item.to ?? ""));
  return [...items].sort((a, b) => end(b).localeCompare(end(a)) || b.from.localeCompare(a.from));
}

/** Puts an item in place of the one at `index`, or adds it at the end when `index` is null. */
export function putItem<T>(items: readonly T[], index: number | null, item: T): T[] {
  if (index === null) return [...items, item];
  return items.map((old, at) => (at === index ? item : old));
}

/** The list without this item. */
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

/** Turns an age band on or off, youngest first. */
export const toggleAges = (chosen: readonly AgeBand[], band: AgeBand): AgeBand[] =>
  AGE_BANDS.filter((item) => (item === band ? !chosen.includes(item) : chosen.includes(item)));

/** True when the form differs from what was saved, so leaving would lose something. */
export function hasChanges(saved: ProfileFields, draft: ProfileFields): boolean {
  return JSON.stringify(saved) !== JSON.stringify(draft);
}
