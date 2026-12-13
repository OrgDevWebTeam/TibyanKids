import {
  type Experience,
  PROFILE_LIMITS,
  type ProfileFields,
  type ProfileSubject,
  type Qualification,
} from "@/lib/api/teacher-profile";

// Editing the teacher's own profile (FE-08, Figma "tibyan v2", 1 · Profile): the experience and
// qualification forms, checked by the same rules as the API (Mousa's `teacherProfileSchema`), so
// the teacher sees a problem before saving. The lists change in place and Save sends the whole
// profile (PUT /teacher/profile).

export type Subject = ProfileSubject["subject"];

/** The design's order of the subject chips. */
export const SUBJECTS: readonly Subject[] = ["arabic", "quran"];

/** What the experience form holds: months as "YYYY-MM", or "" while not chosen. */
export type ExperienceDraft = {
  title: string;
  place: string;
  from: string;
  to: string;
  current: boolean;
};

export type QualificationDraft = { name: string; institution: string };

/** Why a field cannot be saved yet. */
export type Problem = "required" | "tooLong" | "endBeforeStart";

export type ExperienceProblems = Partial<Record<keyof ExperienceDraft, Problem>>;
export type QualificationProblems = Partial<Record<keyof QualificationDraft, Problem>>;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export const emptyExperience = (): ExperienceDraft => ({
  title: "",
  place: "",
  from: "",
  to: "",
  current: false,
});

export const emptyQualification = (): QualificationDraft => ({ name: "", institution: "" });

export function experienceDraft(item: Experience): ExperienceDraft {
  return {
    title: item.title,
    place: item.place,
    from: item.from,
    to: item.to ?? "",
    current: item.current,
  };
}

/** A required text of 1 to 100 letters, after trimming (`filled` in the API). */
function textProblem(value: string): Problem | undefined {
  const text = value.trim();
  if (!text) return "required";
  if (text.length > PROFILE_LIMITS.itemText) return "tooLong";
  return undefined;
}

/** Each field that stops the experience from being saved, and why. */
export function checkExperience(draft: ExperienceDraft): ExperienceProblems {
  const problems: ExperienceProblems = {};
  const title = textProblem(draft.title);
  if (title) problems.title = title;
  const place = textProblem(draft.place);
  if (place) problems.place = place;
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
    place: draft.place.trim(),
    from: draft.from,
    to: draft.current ? null : draft.to,
    current: draft.current,
  };
}

export function checkQualification(draft: QualificationDraft): QualificationProblems {
  const problems: QualificationProblems = {};
  const name = textProblem(draft.name);
  if (name) problems.name = name;
  const institution = textProblem(draft.institution);
  if (institution) problems.institution = institution;
  return problems;
}

export function toQualification(draft: QualificationDraft): Qualification {
  return { name: draft.name.trim(), institution: draft.institution.trim() };
}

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

/** Turns a subject on or off; a subject turned back on keeps its saved description. */
export function toggleSubject(
  chosen: readonly ProfileSubject[],
  subject: Subject,
  saved: readonly ProfileSubject[],
): ProfileSubject[] {
  if (chosen.some((item) => item.subject === subject)) {
    return chosen.filter((item) => item.subject !== subject);
  }
  const before = saved.find((item) => item.subject === subject);
  const next = [...chosen, before ?? { subject, description: "" }];
  return SUBJECTS.flatMap((name) => next.filter((item) => item.subject === name));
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
