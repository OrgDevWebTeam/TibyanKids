import { PageTitle } from "@/shared/components/page-title";
import { TermsArticle } from "@/shared/components/terms-article";
import { DashboardPlanets } from "@/shared/components/dashboard-planets";
import { useI18n } from "@/shared/i18n/locale-data";

/** The terms and the privacy policy for everyone, without a session: the sign-up form links here. */
export function Component() {
  const { dict } = useI18n();
  return (
    <main className="flex-1">
      <PageTitle title={dict.terms.title} />
      <TermsArticle background={<DashboardPlanets page="terms" />} />
    </main>
  );
}
