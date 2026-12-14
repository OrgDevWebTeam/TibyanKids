import { Button } from "@tibyan/ui";
import { Fragment, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
import { ArrowBackIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { useI18n } from "@/i18n/locale-data";
import { ConsentStatus, type ConsentView, WithdrawDialog } from "./consent-parts";
import { useDashboard } from "./dashboard-context";

// The privacy policy (Figma "tibyan v2", section 15, "Privacy Policy" frames): a reading page
// without the sidebar, the policy in a 720px column, and the family's consent in a bar fixed at
// the bottom. Opened from the first-visit pop-up it has no bar, and Back returns to the pop-up.
// Only the policy's own text is here: the design's notes for the lawyer (the draft banner, the date
// and every "[… · LEGAL REVIEW]") stay in Figma, and so do the sections that have no text yet
// (how it is stored, how long we keep it, how to contact us).

type Section = { heading: string; lead?: string; items?: string[]; end?: string };

// The header's Back (Ghost button) keeps to one line; on phones the title beside it truncates.
const BACK = `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control px-3 leading-button font-bold whitespace-nowrap text-on-secondary hover:bg-background ${FOCUS_RING}`;

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.privacyPolicy;
  const navigate = useNavigate();
  const location = useLocation();
  const fromChoice = (location.state as { fromChoice?: boolean } | null)?.fromChoice === true;
  const sections: Section[] = Object.values(t.sections);

  return (
    <>
      <PageTitle title={t.title} />
      {/* Reading header: under the top bar, the surface, 8px by 24px, a subtle border below. */}
      <div className="sticky top-16 z-20 flex min-h-14 items-center gap-2 border-b border-line bg-surface px-4 py-2 lg:top-18 lg:px-6">
        {fromChoice ? (
          <button type="button" onClick={() => void navigate(-1)} className={BACK}>
            <ArrowBackIcon />
            {t.back}
          </button>
        ) : (
          <Link to={`/${locale}/dashboard/parent-profile`} className={BACK}>
            <ArrowBackIcon />
            {t.back}
          </Link>
        )}
        <span className="min-w-0 truncate text-lg leading-6 font-bold text-ink rtl:leading-7">
          {t.title}
        </span>
      </div>

      <article className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 pt-8 pb-12">
        <h1 className="text-[2rem] leading-10 font-bold text-ink rtl:leading-12">{t.title}</h1>
        <p className="leading-6 font-medium text-ink rtl:leading-7">{t.intro}</p>
        {sections.map((section) => (
          <Fragment key={section.heading}>
            <hr className="border-line" />
            <section className="flex flex-col gap-2 leading-6 font-medium text-ink rtl:leading-7">
              <h2 className="text-xl leading-7 font-bold rtl:leading-8">{section.heading}</h2>
              {section.lead && <p>{section.lead}</p>}
              {section.items && (
                <ul className="flex list-disc flex-col gap-1 ps-6">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              {section.end && <p>{section.end}</p>}
            </section>
          </Fragment>
        ))}
      </article>

      {!fromChoice && <ConsentBar />}
    </>
  );
}

/**
 * Consent bar: fixed at the bottom, the surface, 16px by 32px, a subtle border above, with the
 * family's status and its one action, 24px apart in an 880px row. Withdrawing asks first;
 * accepting opens the pop-up on the parent profile, as from "Review and accept".
 */
function ConsentBar() {
  const { dict, locale } = useI18n();
  const t = dict.consent;
  const navigate = useNavigate();
  const { consent, reviewChoice } = useDashboard();
  const [withdrawing, setWithdrawing] = useState(false);
  const { state } = consent;
  // Not answered yet counts as not accepted (the pop-up opens by itself only for a new account).
  if (state.status !== "ready") return null;

  const view: ConsentView =
    state.choice.state === "accepted"
      ? { accepted: true, ...(state.choice.since ? { since: state.choice.since } : {}) }
      : { accepted: false };

  function review() {
    void navigate(`/${locale}/dashboard/parent-profile`);
    reviewChoice();
  }

  return (
    <div className="sticky bottom-0 z-20 mt-auto border-t border-line bg-surface px-4 py-4 lg:px-8">
      <div className="mx-auto flex max-w-[880px] flex-wrap items-center gap-x-6 gap-y-4">
        <ConsentStatus view={view} short />
        {view.accepted ? (
          <Button variant="secondary" onClick={() => setWithdrawing(true)}>
            {t.withdraw}
          </Button>
        ) : (
          <Button onClick={review}>{t.accept}</Button>
        )}
      </div>
      <WithdrawDialog
        open={withdrawing}
        onClose={() => setWithdrawing(false)}
        onWithdraw={consent.withdraw}
      />
    </div>
  );
}
