import { useI18n } from "@/i18n/locale-data";
import { GOOGLE_CLIENT_ID } from "./google-identity";
import { AlertIcon } from "./icons";
import { useGoogleButton } from "./use-google-button";

type GoogleButtonProps = {
  /** Google's token is being checked by the API. */
  busy: boolean;
  problem?: string;
  onCredential: (credential: string) => void;
};

/**
 * "Continue with Google", above the log in and sign up forms. Google draws the button itself, as its
 * rules ask. Without our client id, or when Google's script cannot load, it is left out, and the
 * email and password work as always.
 */
export function GoogleButton({ busy, problem, onCredential }: GoogleButtonProps) {
  const t = useI18n().dict.auth;
  const { holder, isReady } = useGoogleButton(onCredential);

  if (!GOOGLE_CLIENT_ID) return null;
  return (
    <div className="auth-google" data-ready={isReady ? "true" : undefined} aria-busy={busy}>
      <div ref={holder} className="auth-google-button" inert={busy} />
      <p className="sr-only" role="status">
        {busy && t.loading}
      </p>
      {problem && (
        <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
          <AlertIcon />
          <span>{problem}</span>
        </p>
      )}
      <p className="auth-or">
        <span>{t.google.or}</span>
      </p>
    </div>
  );
}
