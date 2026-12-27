import { Button } from "@tibyan/ui";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { AuthField, AuthSelect } from "@/features/sign-in/components/auth-controls";
import { nameError } from "@/shared/utils/auth-rules";
import { countryOptions } from "@/shared/utils/countries";
import { useI18n } from "@/shared/i18n/locale-data";
import { type AuthText, shake, focusFirstInvalid, useFieldDisplay } from "./form-basics";

/** What the parent typed in the two sign-up steps, kept while moving between them. */
export type SignupDraft = {
  name: string;
  country: string;
  email: string;
  password: string;
  confirm: string;
  policy: boolean;
  childConsent: boolean;
};

export const EMPTY_DRAFT: SignupDraft = {
  name: "",
  country: "",
  email: "",
  password: "",
  confirm: "",
  policy: false,
  childConsent: false,
};

export type DraftProps = {
  t: AuthText;
  draft: SignupDraft;
  onDraft: (change: Partial<SignupDraft>) => void;
};

/** Sign up, step 1 (Figma "tibyan v2"): the parent's name and an optional country. */
export function SignupDetailsForm({
  t,
  draft,
  onDraft,
  onContinue,
}: DraftProps & { onContinue: () => void }) {
  const { locale } = useI18n();
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const formRef = useRef<HTMLFormElement>(null);
  const display = useFieldDisplay<"name">();
  const [fixAlert, setFixAlert] = useState("");
  const error = nameError(draft.name);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    display.setSubmitted(true);
    setFixAlert("");
    if (error) {
      shake(formRef.current);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      requestAnimationFrame(() => setFixAlert(t.fixErrors));
      return;
    }
    onContinue();
  }

  return (
    <form ref={formRef} className="auth-form" noValidate onSubmit={handleSubmit}>
      <AuthField
        id="signup-name"
        label={t.name}
        type="text"
        value={draft.name}
        onChange={(name) => {
          onDraft({ name });
          display.touch("name");
        }}
        onBlur={() => display.blur("name")}
        placeholder={t.namePlaceholder}
        autoComplete="name"
        error={display.shows("name") && error ? t.errors[error] : undefined}
      />
      <AuthSelect
        id="signup-country"
        label={t.country}
        labelNote={t.optional}
        value={draft.country}
        onChange={(country) => onDraft({ country })}
        placeholder={t.countryPlaceholder}
        options={countries}
        autoComplete="country"
      />
      <p className="sr-only" role="alert">
        {fixAlert}
      </p>
      <Button type="submit" fullWidth className="auth-submit">
        {t.continue}
      </Button>
    </form>
  );
}
