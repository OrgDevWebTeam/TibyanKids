import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { useState } from "react";
import { useNavigate } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { useFamilyAccount } from "@/features/account/family-account";
import { fill } from "@/features/auth/auth-rules";
import { CircleCheckIcon, CircleXIcon, LogOutIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING, initials } from "@/features/dashboard/parent-frame";
import { formatDate, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { signOut, useSession } from "@/lib/session/session-store";
import {
  ConsentPoints,
  ConsentStatus,
  type ConsentView,
  PolicyLink,
  ShieldBubble,
  WithdrawDialog,
} from "./consent-parts";
import { useDashboard } from "./dashboard-context";
import { CARD, NotificationsCard, PersonalInfoCard, RAISED, SecurityCard } from "./parent-settings";

// Parent Profile (Figma "Parent Dashboard", section 8, and "tibyan v2", section 15 for the
// consent card): the parent's header, Personal information (with its edit form), the family's
// consent, Safety and security, Notifications and logging out. The account comes from
// GET /families/me (docs/contracts/parent-settings.md); until it does, the header and details
// show what sign-in gave.

export function Component() {
  const { dict, locale } = useI18n();
  const p = dict.parentProfile;
  const session = useSession();
  const { kids } = useDashboard();
  const navigate = useNavigate();
  const family = useFamilyAccount();
  const account = family.state.status === "ready" ? family.state.account : undefined;

  const name = account?.name ?? (session.status === "signed-in" ? session.name : undefined);
  const email = session.status === "signed-in" ? session.email : undefined;
  const children = kids.filter((kid) => kid.status !== "archived").length;
  const summary = [
    p.account,
    plural(locale, children, p.children),
    ...(account
      ? [
          fill(p.memberSince, {
            date: formatDate(locale, new Date(account.joinedAt), {
              month: "short",
              year: "numeric",
            }),
          }),
        ]
      : []),
  ].join(" · ");

  function logOut() {
    signOut();
    void navigate(`/${locale}/sign-in`);
  }

  return (
    <>
      <PageTitle title={dict.screens.parentProfile} />
      <div className="flex flex-col gap-1">
        <h1 className="text-[1.75rem] leading-9 font-bold text-ink lg:text-[2rem] lg:leading-10 rtl:leading-11 lg:rtl:leading-12">
          {p.title}
        </h1>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{p.intro}</p>
      </div>

      {/* Parent header: the 96px avatar with the initials in H2, the name and the account. */}
      <section className={`flex items-center gap-4 ${CARD} ${RAISED}`}>
        <span
          aria-hidden="true"
          className="grid size-16 shrink-0 place-items-center rounded-full bg-secondary text-2xl font-bold text-on-secondary lg:size-24 lg:text-[2rem]"
        >
          {initials(name ?? account?.email ?? email ?? "", 2)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          {name && (
            <p className="truncate text-2xl leading-8 font-bold text-ink rtl:leading-9">
              <bdi>{name}</bdi>
            </p>
          )}
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {summary}
          </p>
        </div>
      </section>

      {family.state.status === "failed" && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => void family.reload()}>
              {dict.common.retry}
            </Button>
          }
        >
          {dict.common.loadFailed}
        </AlertBanner>
      )}

      {/* Two columns from 1280px: at 1024 the first one was left about 256px wide, and the consent
          card's title broke a word a line. */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex min-w-0 flex-col gap-6">
          <PersonalInfoCard account={account} keep={family.keep} />
          <ConsentCard />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <SecurityCard account={account} keep={family.keep} />
          <NotificationsCard account={account} keep={family.keep} />
          {/* Log out: no shadow; the outlined button (border/strong, 48px). */}
          <section aria-labelledby="parent-log-out" className={CARD}>
            <div className="flex flex-wrap items-center gap-6">
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"
              >
                <LogOutIcon className="size-5 rtl:-scale-x-100" />
              </span>
              {/* At least 12rem, so the button goes under it rather than squeezing it. */}
              <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
                <h2 id="parent-log-out" className="leading-6 font-bold text-ink">
                  {p.logOutTitle}
                </h2>
                <p className="text-caption font-medium text-ink-muted">{p.logOutBody}</p>
              </div>
              <button
                type="button"
                onClick={logOut}
                className={`inline-flex h-12 items-center gap-2 rounded-button border border-control px-4 leading-button font-bold text-ink hover:bg-surface-muted ${FOCUS_RING}`}
              >
                <LogOutIcon className="size-5 rtl:-scale-x-100" />
                {dict.dashboard.logOut}
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

/**
 * Privacy and consent (PP/Privacy and consent): the header with its status tag, the policy summary,
 * the link to the policy, a divider, then the status and the one action: Withdraw consent when
 * accepted, Review and accept (the pop-up again) when not.
 */
function ConsentCard() {
  const { dict } = useI18n();
  const t = dict.consent;
  const { consent, reviewChoice } = useDashboard();
  const [withdrawing, setWithdrawing] = useState(false);
  const { state } = consent;

  if (state.status === "loading") return <Skeleton className="h-[557px] w-full rounded-card" />;
  if (state.status === "failed") return <LoadFailed />;
  // Not answered yet counts as not accepted: the pop-up opens by itself only for a new account, so
  // the card offers "Review and accept".
  const view: ConsentView =
    state.choice.state === "accepted"
      ? { accepted: true, ...(state.choice.since ? { since: state.choice.since } : {}) }
      : { accepted: false };

  return (
    <section aria-labelledby="consent-title" className={`flex flex-col gap-4 ${CARD} ${RAISED}`}>
      <div className="flex items-start gap-3">
        <ShieldBubble size="card" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="consent-title" className="text-lg leading-6 font-bold text-ink rtl:leading-7">
            {t.title}
          </h2>
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {t.subtitle}
          </p>
        </div>
        <ConsentTag accepted={view.accepted} />
      </div>
      <ConsentPoints answered />
      <PolicyLink />
      <hr className="border-line" />
      <div className="flex flex-wrap items-center gap-4">
        <ConsentStatus view={view} />
        {view.accepted ? (
          <button
            type="button"
            className={`${buttonClasses("secondary")} shrink-0`}
            onClick={() => setWithdrawing(true)}
          >
            {t.withdraw}
          </button>
        ) : (
          <button
            type="button"
            className={`${buttonClasses("secondary")} shrink-0`}
            onClick={reviewChoice}
          >
            {t.review}
          </button>
        )}
      </div>
      <WithdrawDialog
        open={withdrawing}
        onClose={() => setWithdrawing(false)}
        onWithdraw={consent.withdraw}
      />
    </section>
  );
}

/** The status tag: success tint when accepted, bg/sunken when not (Badge, 14px, 800). */
export function ConsentTag({ accepted }: { accepted: boolean }) {
  const { dict } = useI18n();
  const t = dict.consent;
  return accepted ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-success-tint px-2 py-1 text-caption leading-none font-extrabold text-success">
      <CircleCheckIcon className="size-4" />
      {t.accepted}
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-surface-muted px-2 py-1 text-caption leading-none font-extrabold text-ink-muted">
      <CircleXIcon className="size-4" />
      {t.notAccepted}
    </span>
  );
}
