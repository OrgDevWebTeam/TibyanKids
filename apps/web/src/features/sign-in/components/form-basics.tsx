import { Button, buttonClasses } from "@tibyan/ui";
import { type FocusEvent, useState } from "react";
import { type AuthFieldError, fill, passwordStrength } from "@/shared/utils/auth-rules";
import type { GreetingKind } from "@/features/sign-in/utils/greeting";
import { CheckIcon } from "@/shared/components/sign-in-icons";
import type { SavedAccount } from "@/shared/utils/saved-accounts";
import type { Dictionary } from "@/shared/i18n/locale-data";

// G06 and G03: log in and sign up for parents (FR-AUTH-001), from the designer's file. One page
// for both, so switching slides the two halves of the card instead of loading a new page. Sign up
// has two steps and then the four-digit code emailed to the parent (G04, Figma "tibyan v2"). The
// forgotten password (/forgot-password) follows the design's screens with the API's six-digit
// code in place of its link (docs/contracts/forgot-password.md). A new staff member's first password
// (/set-password, from the invitation email) has the same screens with its own words, and so does a
// parent whose account an admin recovered (/recover-account).

export type AuthText = Dictionary["auth"];
export type Group = "login" | "signup" | "forgot" | "setup";
export type View =
  | "accounts"
  | "password"
  | "form"
  | "signup"
  | "signup-account"
  | "signup-code"
  | "google-signup"
  | "login-code"
  | "success"
  | "forgot-email"
  | "forgot-code"
  | "forgot-new"
  | "forgot-done";
/** The screens in the design's order: moving down it is forward, moving up it is back. */
export const VIEW_ORDER: readonly View[] = [
  "accounts",
  "password",
  "form",
  "login-code",
  "signup",
  "signup-account",
  "signup-code",
  "google-signup",
  "success",
  "forgot-email",
  "forgot-code",
  "forgot-new",
  "forgot-done",
];
export type ButtonState = "idle" | "loading" | "success";
export type Success = { kind: GreetingKind; name: string };

/** How long she waves after a successful log in or sign up, before the welcome screen. */
export const WAVE_MS = 2000;
/** When the account opens if there is no greeting to hear: time to read the welcome screen. */
export const SILENT_MS = 3500;

export const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Shakes a form after a failed submit, unless the visitor prefers less motion. */
export function shake(element: HTMLElement | null) {
  if (!element || prefersReducedMotion()) return;
  element.animate(
    [
      { transform: "translateX(0)" },
      { transform: "translateX(-6px)" },
      { transform: "translateX(6px)" },
      { transform: "translateX(-4px)" },
      { transform: "translateX(4px)" },
      { transform: "translateX(0)" },
    ],
    { duration: 420, easing: "cubic-bezier(.36,.07,.19,.97)" },
  );
}

/** Puts the keyboard on a form's first field with an error. */
export function focusFirstInvalid(form: HTMLFormElement | null) {
  form?.querySelector<HTMLInputElement>("[aria-invalid='true']")?.focus();
}

/**
 * When a field's message shows: after the visitor leaves the field or tries to send the form,
 * as in the design. The confirmation is checked as it is typed. `filled` fields start as typed.
 */
export function useFieldDisplay<Field extends string>(filled: readonly Field[] = []) {
  const [touched, setTouched] = useState<Set<Field>>(() => new Set(filled));
  const [blurred, setBlurred] = useState<Set<Field>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  return {
    submitted,
    setSubmitted,
    touch: (field: Field) => setTouched((current) => new Set(current).add(field)),
    blur: (field: Field) => {
      if (touched.has(field)) setBlurred((current) => new Set(current).add(field));
    },
    isTouched: (field: Field) => touched.has(field),
    shows: (field: Field, live = false) =>
      submitted || blurred.has(field) || (live && touched.has(field)),
  };
}

type SubmitButtonProps = {
  state: ButtonState;
  idle: string;
  loading: string;
  done: string;
  /** While working, only the spinner shows (the newer sign-up design); the words stay for screen readers. */
  quietLoading?: boolean;
  disabled?: boolean;
};

/** "Done!" in the button's place: a state to look at, not a button to press (Osama, 23/12). */
export function DoneState({ children }: { children: string }) {
  return (
    <p className={`auth-submit ${buttonClasses("primary", "md", true)}`} data-state="success">
      <CheckIcon />
      {children}
    </p>
  );
}

/** The primary action with the design's three states: ready, working, and done. */
export function SubmitButton({
  state,
  idle,
  loading,
  done,
  quietLoading,
  disabled,
}: SubmitButtonProps) {
  if (state === "success") return <DoneState>{done}</DoneState>;
  return (
    <Button
      type="submit"
      fullWidth
      loading={state === "loading"}
      disabled={disabled}
      className="auth-submit"
    >
      {state === "loading" ? (
        quietLoading ? (
          <span className="sr-only">{loading}</span>
        ) : (
          loading
        )
      ) : (
        idle
      )}
    </Button>
  );
}

/** The account's first letter in a circle. Decorative: the name is written next to it. */
export function Avatar({ account }: { account: SavedAccount }) {
  const initial = (account.name.trim()[0] ?? account.email[0] ?? "").toUpperCase();
  return (
    <span className="auth-avatar" aria-hidden="true">
      {initial}
    </span>
  );
}

export type PasswordHandlers = {
  onPasswordFocus: () => void;
  onPasswordBlur: (event: FocusEvent<HTMLInputElement>) => void;
};

/**
 * The new password's strength under its field. It rates a password that meets the rules; while a
 * capital or a symbol is missing, the field's own message says what to add instead.
 */
export function StrengthMeter({
  id,
  t,
  password,
  error,
}: {
  id: string;
  t: AuthText;
  password: string;
  error?: AuthFieldError;
}) {
  const missingKind = error === "passwordNoCapital" || error === "passwordNoSpecial";
  const strength = missingKind ? 0 : passwordStrength(password);
  return (
    <div id={id} className="auth-strength" data-level={strength}>
      {strength > 0 && (
        <>
          <span className="auth-bars" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>
            {fill(t.strength, { level: t.strengthLevels[String(strength) as "1" | "2" | "3"] })}
            {strength < 3 && ` · ${t.strengthTip}`}
          </span>
        </>
      )}
    </div>
  );
}
