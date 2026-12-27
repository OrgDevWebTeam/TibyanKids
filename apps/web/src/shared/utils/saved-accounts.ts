import { nameFromEmail } from "./auth-rules";

/**
 * An account remembered on this device so a parent can pick it at sign-in. Only the email and a
 * display name: never a password. The session and its token are kept by session-store.
 */
export type SavedAccount = { email: string; name: string };

const ACCOUNTS_KEY = "tibyan.accounts.v1";
const REMEMBER_KEY = "tibyan.remember";
const MUTED_KEY = "tibyan.muted";
const MAX_ACCOUNTS = 5;

/** A value kept on this device, or none. */
function read(key: string): unknown {
  // Storage can be missing or full: the page still works without it
  try {
    const value = localStorage.getItem(key);
    return value === null ? undefined : (JSON.parse(value) as unknown);
  } catch {
    return undefined;
  }
}

/** Keeps a value on this device. */
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not saved: the next visit starts without it.
  }
}

/** Whether a kept account is whole. */
function isSavedAccount(value: unknown): value is SavedAccount {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as SavedAccount).email === "string" &&
    typeof (value as SavedAccount).name === "string"
  );
}

/** The accounts saved on this device, most recent first. */
export function savedAccounts(): SavedAccount[] {
  const value = read(ACCOUNTS_KEY);
  return Array.isArray(value) ? value.filter(isSavedAccount) : [];
}

/** Whether both emails are the same. */
const sameEmail = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Saves an account at the top of the list, five at most. */
export function saveAccount(email: string, name?: string): SavedAccount {
  const clean = email.trim();
  const accounts = savedAccounts();
  const existing = accounts.find((account) => sameEmail(account.email, clean));
  const saved = { email: clean, name: name ?? existing?.name ?? nameFromEmail(clean) };
  const others = accounts.filter((account) => !sameEmail(account.email, clean));
  write(ACCOUNTS_KEY, [saved, ...others].slice(0, MAX_ACCOUNTS));
  return saved;
}

/** The account's email changed: the sign-in page offers the new one, if it offered the old one. */
export function renameAccount(oldEmail: string, email: string) {
  write(
    ACCOUNTS_KEY,
    savedAccounts().map((account) =>
      sameEmail(account.email, oldEmail) ? { ...account, email } : account,
    ),
  );
}

/** Removes an account from this device. */
export function forgetAccount(email: string) {
  write(
    ACCOUNTS_KEY,
    savedAccounts().filter((account) => !sameEmail(account.email, email)),
  );
}

/** Whether "Remember me" is ticked. It starts ticked, as in the design. */
export function rememberChoice(): boolean {
  return read(REMEMBER_KEY) !== false;
}

/** Keeps the "remember me" choice. */
export function setRememberChoice(remember: boolean) {
  write(REMEMBER_KEY, remember);
}

/** Whether the character's voice is muted on this device. */
export function mutedChoice(): boolean {
  return read(MUTED_KEY) === true;
}

/** Keeps whether the sound is off. */
export function setMutedChoice(muted: boolean) {
  write(MUTED_KEY, muted);
}
