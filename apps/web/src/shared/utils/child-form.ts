/** Ages a parent can add a child at, as in the API. The screens never write the top age. */
export const MIN_CHILD_AGE = 6;
export const MAX_CHILD_AGE = 18;

/** Same limit as the API (CHILD_NAME_MAX_LENGTH). */
export const DISPLAY_NAME_MAX_LENGTH = 50;

/** The G08 number pad takes four digits. */
export const CHILD_PIN_LENGTH = 4;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A date as the text of its day. */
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

/** The new PIN: any four digits, also easy ones (2026-12-26). The API takes 0–9 only, so Arabic digits change. */
export type NewPinCheck = { pin: string; complete: boolean };

/** The PIN's digits, and whether it can be saved. */
export function checkNewPin(typed: string): NewPinCheck {
  const pin = toLatinDigits(typed).replace(/\D/g, "").slice(0, CHILD_PIN_LENGTH);
  return { pin, complete: pin.length === CHILD_PIN_LENGTH };
}

/** Arabic-Indic (٠–٩) and Eastern Arabic (۰–۹) digits as 0–9. */
export function toLatinDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16));
}
