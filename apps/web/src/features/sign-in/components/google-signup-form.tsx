import { Button } from "@tibyan/ui";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import { type GoogleProfile } from "@/shared/session/google-account";
import { AuthCheckbox, AuthField, AuthSelect } from "./auth-controls";
import { nameError } from "@/shared/utils/auth-rules";
import { ChildConsentLabel } from "./child-consent-label";
import { countryOptions } from "@/shared/utils/countries";
import { AlertIcon } from "@/shared/components/sign-in-icons";

/** What the new parent confirms, with the policies and the consent for their children. */
export type GoogleSignupDetails = { name: string; country?: string };

type GoogleSignupFormProps = {
  profile: GoogleProfile;
  busy: boolean;
  problem?: string;
  onSubmit: (details: GoogleSignupDetails) => void;
};

/**
 * The first time with Google: the name from Google, an optional country, the parent's agreement,
 * which the API requires, and their consent for their children. Google has checked the email, so there is no code and no password.
 */
export function GoogleSignupForm({ profile, busy, problem, onSubmit }: GoogleSignupFormProps) {
  const { locale, dict } = useI18n();
  const t = dict.auth;
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(profile.name);
  const [country, setCountry] = useState("");
  const [hasAgreed, setHasAgreed] = useState(false);
  const [hasConsented, setHasConsented] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const wrongName = nameError(name);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setIsSubmitted(true);
    if (wrongName || !hasAgreed || !hasConsented) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(),
      );
      return;
    }
    onSubmit({ name: name.trim(), country: country || undefined });
  }

  return (
    <form ref={formRef} className="auth-form" noValidate onSubmit={handleSubmit}>
      <AuthField
        id="google-name"
        label={t.name}
        type="text"
        value={name}
        onChange={setName}
        placeholder={t.namePlaceholder}
        autoComplete="name"
        error={isSubmitted && wrongName ? t.errors[wrongName] : undefined}
      />
      <AuthSelect
        id="google-country"
        label={t.country}
        labelNote={t.optional}
        value={country}
        onChange={setCountry}
        placeholder={t.countryPlaceholder}
        options={countries}
        autoComplete="country"
      />
      <AuthCheckbox
        id="google-policy"
        checked={hasAgreed}
        onChange={setHasAgreed}
        error={isSubmitted && !hasAgreed ? t.errors.policyRequired : ""}
      >
        {t.policy}
      </AuthCheckbox>
      <AuthCheckbox
        id="google-child-consent"
        checked={hasConsented}
        onChange={setHasConsented}
        error={isSubmitted && !hasConsented ? t.errors.policyRequired : ""}
      >
        <ChildConsentLabel />
      </AuthCheckbox>
      {problem && (
        <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
          <AlertIcon />
          <span>{problem}</span>
        </p>
      )}
      <Button type="submit" fullWidth loading={busy} className="auth-submit">
        {busy ? t.loading : t.signupButton}
      </Button>
    </form>
  );
}
