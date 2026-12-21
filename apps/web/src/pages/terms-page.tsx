import { PageTitle } from "@/components/page-title";
import { TermsArticle } from "@/features/consent/terms-article";
import { DashboardPlanets } from "@/features/dashboard/dashboard-planets";
import { useI18n } from "@/i18n/locale-data";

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
