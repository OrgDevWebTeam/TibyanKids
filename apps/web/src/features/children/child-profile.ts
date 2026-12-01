import {
  ageOn,
  DISPLAY_NAME_MAX_LENGTH,
  MAX_CHILD_AGE,
  MIN_CHILD_AGE,
  parseDate,
} from "./child-form";
import { type AgeBand, type ChildChanges, type ChildDetails, type NewChild } from "./children-api";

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

/** Each age band's name, as on the landing page's preview (Little Explorer for 6–8, ...). */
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
 * the gender are in the design, but the API does not store them yet, so they are not sent.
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
  return { ...EMPTY_CHILD_FORM, name: child.name, dateOfBirth: child.dateOfBirth };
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
  return { name: values.name.trim(), dateOfBirth: values.dateOfBirth };
}

/** Only the fields the parent changed, so the API gets the smallest update. */
export function childChanges(child: ChildDetails, values: ChildFormValues): ChildChanges {
  const changes: ChildChanges = {};
  const name = values.name.trim();

  if (name !== child.name) changes.name = name;
  if (values.dateOfBirth !== child.dateOfBirth) changes.dateOfBirth = values.dateOfBirth;

  return changes;
}
