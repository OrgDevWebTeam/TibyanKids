import type { Dispatch, SetStateAction, FocusEvent } from "react";
import type { SignupDraft } from "@/features/sign-in/components/signup-details-form";
import type { Dictionary } from "@/shared/i18n/locale-data";
import { AuthCheckbox, AuthField } from "@/features/sign-in/components/auth-controls";
import type { AuthFieldError } from "@/shared/utils/auth-rules";
import { ChildConsentLabel } from "@/features/sign-in/components/child-consent-label";
import { StrengthMeter } from "./form-basics";
import type { SignedInAccount } from "@/shared/session/account";

type SignupPasswordProps = {
  t: Dictionary["auth"];
  password: string;
  onDraft: (change: Partial<SignupDraft>) => void;
  display: {
    submitted: boolean;
    setSubmitted: Dispatch<SetStateAction<boolean>>;
    touch: (field: SignupField) => void;
    blur: (field: SignupField) => void;
    isTouched: (field: SignupField) => boolean;
    shows: (field: SignupField, live?: boolean) => boolean;
  };
  onPasswordFocus: () => void;
  onPasswordBlur: (event: FocusEvent<HTMLInputElement>) => void;
  errorText: (field: SignupField, live?: boolean) => string | undefined;
  account: PendingAccount | undefined;
  errors: Record<SignupField, AuthFieldError | undefined>;
  confirm: string;
  policy: boolean;
  childConsent: boolean;
};

/** The password twice, and how strong it is. */
export function SignupPassword({
  t,
  password,
  onDraft,
  display,
  onPasswordFocus,
  onPasswordBlur,
  errorText,
  account,
  errors,
  confirm,
  policy,
  childConsent,
}: SignupPasswordProps) {
  return (
    <>
      <AuthField
        id="signup-password"
        label={t.password}
        type="password"
        value={password}
        onChange={(value) => {
          onDraft({ password: value });
          display.touch("password");
          onPasswordFocus();
        }}
        onFocus={onPasswordFocus}
        onBlur={(event) => {
          display.blur("password");
          onPasswordBlur(event);
        }}
        placeholder={t.passwordPlaceholder}
        autoComplete="new-password"
        error={errorText("password")}
        showLabel={t.showPassword}
        hideLabel={t.hidePassword}
        extraDescriptionId="signup-strength"
        disabled={Boolean(account)}
      >
        <StrengthMeter id="signup-strength" t={t} password={password} error={errors.password} />
      </AuthField>
      <AuthField
        id="signup-confirm"
        label={t.confirm}
        type="password"
        value={confirm}
        onChange={(value) => {
          onDraft({ confirm: value });
          display.touch("confirm");
          onPasswordFocus();
        }}
        onFocus={onPasswordFocus}
        onBlur={(event) => {
          display.blur("confirm");
          onPasswordBlur(event);
        }}
        placeholder={t.confirmPlaceholder}
        autoComplete="new-password"
        error={errorText("confirm", true)}
        ok={display.isTouched("confirm") && !errors.confirm ? t.confirmOk : undefined}
        showLabel={t.showPassword}
        hideLabel={t.hidePassword}
        disabled={Boolean(account)}
      />
      <AuthCheckbox
        id="signup-policy"
        checked={policy}
        onChange={(checked) => {
          onDraft({ policy: checked });
          display.touch("policy");
        }}
        error={errorText("policy", true) ?? ""}
        disabled={Boolean(account)}
      >
        {t.policy}
      </AuthCheckbox>
      <AuthCheckbox
        id="signup-child-consent"
        checked={childConsent}
        onChange={(checked) => {
          onDraft({ childConsent: checked });
          display.touch("childConsent");
        }}
        error={errorText("childConsent", true) ?? ""}
        disabled={Boolean(account)}
      >
        <ChildConsentLabel />
      </AuthCheckbox>
    </>
  );
}

/** An account waiting for its emailed code: new from step 2, or logging in before it was verified. */
export type PendingAccount = {
  token: string;
  email: string;
  name: string;
  signedIn: SignedInAccount;
};

export type SignupField = "email" | "password" | "confirm" | "policy" | "childConsent";
