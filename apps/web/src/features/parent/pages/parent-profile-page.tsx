import { AlertBanner, Button, buttonClasses } from "@tibyan/ui";
import { Link, useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { useFamilyAccount } from "@/shared/utils/family-account";
import { fill } from "@/shared/utils/auth-rules";
import { LogOutIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING, initials } from "@/shared/components/frame-look";
import { formatDate, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { signOut, useSession } from "@/shared/session/session-store";
import { ConsentStatus } from "@/features/parent/components/consent-parts";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import { DeleteAccount } from "@/features/parent/components/delete-account";
import { CARD, PHONE_PADDING, RAISED } from "@/shared/components/settings-look";
import { NotificationsCard } from "@/shared/components/notifications-card";
import { PersonalInfoCard } from "@/shared/components/personal-info-card";
import { SecurityCard } from "@/shared/components/security-card";

// Parent Profile (Figma "Parent Dashboard", section 8): the parent's header, Personal information
// (with its edit form), Safety and security, Notifications, logging out and deleting the account.
// The consent card of "tibyan v2" (section 15) is not here: a parent cannot withdraw consent (team
// lead, 15/12); only a family that has not accepted sees a way to do it. The account comes from GET /families/me (docs/contracts/parent-settings.md); until
// it does, the header and details show what sign-in gave.

export function Component() {
  const { dict, locale } = useI18n();
  const p = dict.parentProfile;
  const session = useSession();
  const { allKids } = useDashboard();
  const navigate = useNavigate();
  const family = useFamilyAccount();
  const account = family.state.status === "ready" ? family.state.account : undefined;

  const name = account?.name ?? (session.status === "signed-in" ? session.name : undefined);
  const email = session.status === "signed-in" ? session.email : undefined;
  const children = allKids.filter((kid) => kid.status !== "archived").length;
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

      {/* Parent header: the 96px avatar with the initials in H2, over the name on a phone. */}
      <section
        className={`flex flex-col gap-4 lg:flex-row lg:items-center ${CARD} ${PHONE_PADDING} ${RAISED}`}
      >
        <span
          aria-hidden="true"
          className="grid size-24 shrink-0 place-items-center rounded-full bg-secondary text-[2rem] font-bold text-on-secondary"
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

      {/* Two columns from 1280px: at 1024 the first one was left about 256px wide. */}
      <div className="grid items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          <PersonalInfoCard account={account} keep={family.keep} />
          <AcceptPolicyCard />
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          <SecurityCard account={account} keep={family.keep} />
          <NotificationsCard account={account} keep={family.keep} />
          {/* Log out: no shadow; the outlined button (border/strong, 48px). */}
          <section aria-labelledby="parent-log-out" className={`${CARD} ${PHONE_PADDING}`}>
            <div className="flex flex-wrap items-center gap-4 lg:gap-6">
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"
              >
                <LogOutIcon className="size-5 rtl:-scale-x-100" />
              </span>
              {/* At least 5rem, so on a very narrow phone the button goes under it. */}
              <div className="flex min-w-0 flex-1 basis-20 flex-col gap-1">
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
          <DeleteAccount email={account?.email ?? email} googleLinked={account?.googleLinked} />
        </div>
      </div>
    </>
  );
}

/**
 * Only for a family that has not accepted (an account from before the sign-up form asked): the status
 * and "Review and accept", which opens the terms, where they accept. Accepted, there is no card.
 */
function AcceptPolicyCard() {
  const { dict, locale } = useI18n();
  const { consent } = useDashboard();
  if (consent.state.status !== "ready" || consent.state.choice.state === "accepted") return null;

  return (
    <section
      aria-label={dict.terms.title}
      className={`flex flex-wrap items-center gap-4 ${CARD} ${RAISED}`}
    >
      <ConsentStatus view={{ accepted: false }} />
      <Link
        to={`/${locale}/dashboard/privacy`}
        className={`${buttonClasses("secondary")} shrink-0`}
      >
        {dict.consent.review}
      </Link>
    </section>
  );
}
