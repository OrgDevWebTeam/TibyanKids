import {
  ageOn,
  DISPLAY_NAME_MAX_LENGTH,
  MAX_CHILD_AGE,
  MIN_CHILD_AGE,
  parseDate,
} from "@/shared/utils/child-form";
import {
  type AgeBand,
  type ChildChanges,
  type ChildDetails,
  type NewChild,
} from "@/shared/api/children-api";

// Rules for a child's details on the parent dashboard (Figma "Parent Dashboard": Add Child and
// Child Profile). Pure functions, so they are easy to test; the API checks every field again.

/** The sidebar lists children youngest first (PD/Sidebar: "By age"). Same birthday: by name. */
export function sortByAge(children: ChildDetails[]): ChildDetails[] {
  return [...children].sort(
    (a, b) => b.dateOfBirth.localeCompare(a.dateOfBirth) || a.name.localeCompare(b.name),
  );
}

/** The child's age in whole years on `today`, or undefined if the date is not a real date. */
export function childAge(dateOfBirth: string, today: Date): number | undefined {
  const date = parseDate(dateOfBirth);
  return date ? ageOn(date, today) : undefined;
}

/** Each age band's name, from the CRS personas (Explorer for 6–8, ...), as on the landing page. */
export const BAND_KEYS = {
  "6-8": "explorer",
  "9-11": "navigator",
  "12-14": "captain",
} as const satisfies Record<AgeBand, string>;

/** The design's two gender options, in its order. */
export const GENDERS = ["female", "male"] as const;
export type ChildGender = (typeof GENDERS)[number];

/**
 * The child form (Add Child, and editing on Child Profile) as the inputs hold it. The nickname and
 * the gender are optional (the API stores them since #126 and #123).
 */
export type ChildFormValues = {
  name: string;
  nickname: string;
  /** As the date input gives it: YYYY-MM-DD, or empty. */
  dateOfBirth: string;
  gender: ChildGender | "";
};

export type ChildFormError = "required" | "tooLong" | "ageRange";

export type ChildFormErrors = Partial<Record<keyof ChildFormValues, ChildFormError>>;

/** An empty Add Child form. */
export const EMPTY_CHILD_FORM: ChildFormValues = {
  name: "",
  nickname: "",
  dateOfBirth: "",
  gender: "",
};

/** The form filled with the child's saved details. */
export function toChildForm(child: ChildDetails): ChildFormValues {
  return {
    name: child.name,
    nickname: child.nickname ?? "",
    dateOfBirth: child.dateOfBirth,
    gender: child.gender ?? "",
  };
}

/** Checks the form before it is sent, for the parent's convenience. */
export function validateChildForm(values: ChildFormValues, today: Date): ChildFormErrors {
  const errors: ChildFormErrors = {};
  const name = values.name.trim();

  if (name === "") errors.name = "required";
  else if (name.length > DISPLAY_NAME_MAX_LENGTH) errors.name = "tooLong";

  if (values.nickname.trim().length > DISPLAY_NAME_MAX_LENGTH) errors.nickname = "tooLong";

  const age = childAge(values.dateOfBirth, today);
  if (age === undefined) errors.dateOfBirth = "required";
  else if (age < MIN_CHILD_AGE || age > MAX_CHILD_AGE) errors.dateOfBirth = "ageRange";

  return errors;
}

/** What Add Child sends (POST /api/v1/children); the API sets the home language itself. */
export function toNewChild(values: ChildFormValues): NewChild {
  const nickname = values.nickname.trim();
  return {
    name: values.name.trim(),
    dateOfBirth: values.dateOfBirth,
    ...(nickname ? { nickname } : {}),
    ...(values.gender ? { gender: values.gender } : {}),
  };
}

/** Only the fields the parent changed, so the API gets the smallest update. */
export function childChanges(child: ChildDetails, values: ChildFormValues): ChildChanges {
  const changes: ChildChanges = {};
  const name = values.name.trim();

  const nickname = values.nickname.trim();

  if (name !== child.name) changes.name = name;
  // The API cannot clear a nickname or a gender (it refuses an empty one), so only a new value is
  // sent: emptying the field keeps the saved one.
  if (nickname && nickname !== (child.nickname ?? "")) changes.nickname = nickname;
  if (values.dateOfBirth !== child.dateOfBirth) changes.dateOfBirth = values.dateOfBirth;
  if (values.gender && values.gender !== child.gender) changes.gender = values.gender;

  return changes;
}

/**
 * Whether the parent typed the child's name to confirm deleting them. The design shows the name in
 * capitals ("Type LAYLA to confirm"), so the letters' case does not count.
 */
export function confirmsName(typed: string, name: string): boolean {
  const same = (text: string) => text.trim().toLocaleLowerCase();
  return name.trim() !== "" && same(typed) === same(name);
}
