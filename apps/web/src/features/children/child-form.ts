/**
 * Ages a parent can add a child at, as the API (src/constants/index.js). The last band is 12 and over
 * (Osama, 17/12); the screens never write the top age.
 */
export const MIN_CHILD_AGE = 6;
export const MAX_CHILD_AGE = 18;

/** Same limit as the API (CHILD_NAME_MAX_LENGTH). */
export const DISPLAY_NAME_MAX_LENGTH = 50;

/** The G08 number pad takes four digits. */
export const CHILD_PIN_LENGTH = 4;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A date input value as a UTC date, or undefined if it is not a real date. */
export function parseDate(value: string): Date | undefined {
  if (!DATE_PATTERN.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || toIsoDate(date) !== value ? undefined : date;
}

/** Age in whole years on `today`, counted in UTC like the API does. */
export function ageOn(dateOfBirth: Date, today: Date): number {
  let age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const months = today.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (months < 0 || (months === 0 && today.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age;
}

/** The earliest and latest dates of birth a child can have today, for the date input. */
export function dateOfBirthRange(today: Date): { min: string; max: string } {
  const latest = new Date(today);
  latest.setUTCFullYear(today.getUTCFullYear() - MIN_CHILD_AGE);
  const earliest = new Date(today);
  earliest.setUTCFullYear(today.getUTCFullYear() - MAX_CHILD_AGE - 1);
  earliest.setUTCDate(earliest.getUTCDate() + 1);
  return { min: toIsoDate(earliest), max: toIsoDate(latest) };
}

/**
 * What the parent typed as a new PIN (Child Profile, "Child PIN" card): four digits, and not too
 * easy to guess. The design names the easy ones: repeats like 1111 and runs like 1234 (or 4321).
 * Arabic-Indic digits count as their Latin twins, since the API takes 0–9 only.
 */
export type NewPinCheck = { pin: string; problem?: "incomplete" | "tooEasy" };

export function checkNewPin(typed: string): NewPinCheck {
  const pin = toLatinDigits(typed).replace(/\D/g, "").slice(0, CHILD_PIN_LENGTH);
  if (pin.length < CHILD_PIN_LENGTH) return { pin, problem: "incomplete" };
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((digit, i) => digit - digits[i]!);
  const repeats = steps.every((step) => step === 0);
  const run = steps.every((step) => step === 1) || steps.every((step) => step === -1);
  return repeats || run ? { pin, problem: "tooEasy" } : { pin };
}

/** Arabic-Indic (٠–٩) and Eastern Arabic (۰–۹) digits as 0–9. */
export function toLatinDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16));
}
