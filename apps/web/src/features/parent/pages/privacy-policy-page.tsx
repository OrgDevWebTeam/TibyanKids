import { AlertBanner, Button } from "@tibyan/ui";
import { useState } from "react";
import { Link } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { TermsArticle } from "@/shared/components/terms-article";
import { DashboardPlanets } from "@/shared/components/dashboard-planets";
import { ArrowBackIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import { ConsentStatus, type ConsentView } from "@/features/parent/components/consent-parts";
import { useDashboard } from "@/features/parent/utils/dashboard-context";

// The terms and the privacy policy in the dashboard (Figma "Parent Dashboard", section 15, "Privacy
// Policy" frames): a reading page without the sidebar, and the family's consent in a bar fixed at
// the bottom. The same text is public at /terms.

// The header's Back (Ghost button) keeps to one line; on phones the title beside it truncates.
const BACK = `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control px-3 leading-button font-bold whitespace-nowrap text-on-secondary hover:bg-background ${FOCUS_RING}`;

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.terms;

  return (
    <>
      <PageTitle title={t.title} />
      {/* Reading header: under the top bar, the surface, 8px by 24px, a subtle border below,
          Back at the start and the title at the end. */}
      <div className="sticky top-16 z-20 flex min-h-14 items-center gap-2 border-b border-line bg-surface px-4 py-2 lg:top-18 lg:px-6">
        <Link to={`/${locale}/dashboard/parent-profile`} className={BACK}>
          <ArrowBackIcon />
          {t.back}
        </Link>
        <span className="min-w-0 flex-1 truncate text-end text-lg leading-6 font-bold text-ink rtl:leading-7">
          {t.title}
        </span>
      </div>
      <TermsArticle background={<DashboardPlanets page="terms" />} />
      <ConsentBar />
    </>
  );
}

/**
 * Consent bar: fixed at the bottom, the surface, 16px by 32px, a subtle border above, with the
 * family's status, 24px apart from Accept in an 880px row. Accept is only for an account from before
 * the sign-up form asked. Accepted, there is nothing to press: a parent cannot withdraw (team lead,
 * 15/12).
 */
function ConsentBar() {
  const { dict } = useI18n();
  const t = dict.consent;
  const { consent } = useDashboard();
  const { state } = consent;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  if (state.status !== "ready") return null;

  const view: ConsentView =
    state.choice.state === "accepted"
      ? { accepted: true, ...(state.choice.since ? { since: state.choice.since } : {}) }
      : { accepted: false };

  async function accept() {
    setSaving(true);
    setError(undefined);
    const result = await consent.accept();
    setSaving(false);
    // The API records consent only for a verified email (403).
    if (!result.ok) setError(result.error.kind === "forbidden" ? t.verifyEmail : t.failed);
  }

  return (
    <div className="sticky bottom-0 z-20 mt-auto border-t border-line bg-surface px-4 py-4 lg:px-8">
      <div className="mx-auto flex max-w-[880px] flex-col gap-4">
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <ConsentStatus view={view} />
          {!view.accepted && (
            <Button onClick={() => void accept()} loading={saving}>
              {t.accept}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
