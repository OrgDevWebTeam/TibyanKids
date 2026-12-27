import { Link } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";

/**
 * The words of the sign-up form's second checkbox: the parent's consent for their children, with a
 * link to the terms. It opens in a new tab, so nothing typed in the form is lost.
 */
export function ChildConsentLabel() {
  const { locale, dict } = useI18n();
  const t = dict.auth;
  const [before, after] = t.childConsent.split("{link}");
  return (
    <>
      {before}
      <Link to={`/${locale}/terms`} target="_blank" rel="noopener" className="auth-inline-link">
        {t.childConsentLink}
        <span className="sr-only"> {t.opensNewTab}</span>
      </Link>
      {after}
    </>
  );
}
