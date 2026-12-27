import {
  type AgeBand,
  type ProfileFields,
  type Subject,
  type TeacherProfile,
  editableFields,
  getMyProfile,
} from "@/shared/api/teacher-profile";
import { type DetailsProblems, checkDetails, toYears, yearsText } from "./profile-edit";

// The teacher's first setup (Figma "Teacher dashboard", 6 · Onboarding): About you, What you
// teach, Time zone, then All set. Nothing is saved until "Finish setup": one PUT of the whole
// profile, so a teacher who stops halfway is asked again next time.

export const ONBOARDING_STEPS = ["about", "teaching", "zone", "done"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** What the four steps fill in. */
export type OnboardingDraft = {
  name: string;
  /** ISO 3166-1 two-letter code, or "" while none is picked. */
  nationality: string;
  subjects: Subject[];
  ageBands: AgeBand[];
  /** As typed: whole years, or "". */
  years: string;
};

/** A teacher who has never saved a profile is set up first. */
export const needsOnboarding = (profile: TeacherProfile): boolean => profile.updatedAt === null;

/** The draft starts from what the account already has (the name, at least). */
export function onboardingDraft(profile: TeacherProfile): OnboardingDraft {
  return {
    name: profile.name ?? "",
    nationality: profile.nationality ?? "",
    subjects: [...profile.subjects],
    ageBands: [...profile.ageBands],
    years: yearsText(profile.yearsOfExperience),
  };
}

/** Step 1: the name is needed, as on the profile. */
export function checkAbout(draft: OnboardingDraft): DetailsProblems {
  const { name } = checkDetails(draft.name, "");
  return name ? { name } : {};
}

export type TeachingProblems = DetailsProblems & { subjects?: "required" };

/** Step 2: at least one subject ("Pick one or both") and age band, and whole years when given. */
export function checkTeaching(draft: OnboardingDraft): TeachingProblems {
  const details = checkDetails("-", draft.years, draft.ageBands);
  return {
    ...(draft.subjects.length === 0 && { subjects: "required" as const }),
    ...details,
  };
}

/**
 * The whole profile to save: the steps' fields, and what the teacher may already have
 * (a PUT saves a left-out field empty).
 */
export function onboardingFields(profile: TeacherProfile, draft: OnboardingDraft): ProfileFields {
  return {
    ...editableFields(profile),
    name: draft.name.trim(),
    nationality: draft.nationality || null,
    yearsOfExperience: toYears(draft.years),
    subjects: draft.subjects,
    ageBands: draft.ageBands,
  };
}

/** The login already found set up, so the pages after it do not ask the API again. */
let setUpFor: string | null = null;

/** Called once "Finish setup" has saved the profile. */
export function markOnboarded(token: string): void {
  setUpFor = token;
}

/**
 * True when the teacher has never saved a profile, so the teacher's pages open the setup first.
 * Read once per login; when the profile cannot be read, the page opens as usual.
 */
export async function shouldOnboard(token: string): Promise<boolean> {
  if (setUpFor === token) return false;
  const result = await getMyProfile(token);
  if (!result.ok) return false;
  if (needsOnboarding(result.data)) return true;
  setUpFor = token;
  return false;
}
