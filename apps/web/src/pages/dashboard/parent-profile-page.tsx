import { Skeleton, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import {
  CircleCheckIcon,
  CircleXIcon,
  LogOutIcon,
  PencilIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING, initials } from "@/features/dashboard/parent-frame";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { signOut, useSession } from "@/lib/session/session-store";
import { useTheme } from "@/lib/theme";
import {
  ConsentPoints,
  ConsentStatus,
  type ConsentView,
  PolicyLink,
  ShieldBubble,
  WithdrawDialog,
} from "./consent-parts";
import { useDashboard } from "./dashboard-context";

// Parent Profile (Figma "tibyan v2", section 15, rows 2–4): the parent's details, the family's
// consent and logging out. The details have no API to change them yet, so "Edit" waits for it,
// and the country and "member since" are not shown (the API does not send them after sign-in).
// The design's Safety and security (password) and Notifications cards come with their APIs.

const CARD = "rounded-card border border-line bg-surface p-6";
// Elevation/1: the details and consent cards.
const RAISED =
  "shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent),0_1px_2px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

export function Component() {
  const { dict, locale } = useI18n();
  const p = dict.parentProfile;
  const session = useSession();
  const { kids } = useDashboard();
  const navigate = useNavigate();
  const [theme] = useTheme();

  const name = session.status === "signed-in" ? session.name : undefined;
  const email = session.status === "signed-in" ? session.email : undefined;
  const children = kids.filter((kid) => kid.status !== "archived").length;
  const account = [p.account, plural(locale, children, p.children)].join(" · ");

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
          {initials(name ?? email ?? "", 2)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          {name && (
            <p className="truncate text-2xl leading-8 font-bold text-ink rtl:leading-9">
              <bdi>{name}</bdi>
            </p>
          )}
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {account}
          </p>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="parent-info" className={`flex flex-col ${CARD} ${RAISED}`}>
            <div className="flex min-h-11 items-center justify-between gap-2 pb-4">
              <h2 id="parent-info" className="text-lg leading-6 font-bold text-ink rtl:leading-7">
                {p.info}
              </h2>
              {/* Changing the details needs an API (PATCH of the parent's account). */}
              <button
                type="button"
                aria-disabled="true"
                aria-label={p.edit}
                className={`grid size-11 place-items-center rounded-full text-link ${FOCUS_RING}`}
              >
                <PencilIcon className="size-6" />
              </button>
            </div>
            <dl className="flex flex-col divide-y divide-line">
              {name && (
                <Detail label={p.fullName}>
                  <bdi>{name}</bdi>
                </Detail>
              )}
              {email && (
                <Detail label={p.email}>
                  <bdi>{email}</bdi>
                </Detail>
              )}
              <Detail label={p.language}>{p.languageName}</Detail>
              <Detail label={p.theme}>{p.themes[theme]}</Detail>
            </dl>
          </section>
          <ConsentCard />
        </div>

        {/* Log out: no shadow; the outlined button (border/strong, 48px). */}
        <section aria-labelledby="parent-log-out" className={CARD}>
          <div className="flex flex-wrap items-center gap-6">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"
            >
              <LogOutIcon className="size-5 rtl:-scale-x-100" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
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
    </>
  );
}

/** A row of Personal information: a Caption label over a Label value, 16px above and below. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-4 last:pb-0">
      <dt className="text-caption font-medium text-ink-muted">{label}</dt>
      <dd className="leading-6 font-bold break-words text-ink">{children}</dd>
    </div>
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
  // Unanswered, the pop-up is open over the page; the card waits for the choice.
  if (state.choice.state === "unanswered")
    return <Skeleton className="h-[557px] w-full rounded-card" />;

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
