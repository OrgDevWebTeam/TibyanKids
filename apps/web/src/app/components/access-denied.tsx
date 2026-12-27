import { EmptyState, buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";

/** X06 — "no permission", without a word about the page or its data. */
export function AccessDenied() {
  // Not used yet: area pages show it once the API answers a permission check (ADR-0006)
  const { dict, locale } = useI18n();

  return (
    <EmptyState
      headingLevel={1}
      title={dict.accessDenied.title}
      description={dict.accessDenied.body}
      action={
        <Link to={`/${locale}`} className={buttonClasses("secondary")}>
          {dict.accessDenied.home}
        </Link>
      }
    />
  );
}
