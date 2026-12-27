import { Button } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import moonUrl from "@/assets/child/moon-sleep.webp";
import rocketUrl from "@/assets/home/rocket.webp";
import { LOGOS } from "@/shared/utils/brand-logos";
import { PageTitle } from "@/shared/components/page-title";
import { codeFromHash, signInChild } from "@/shared/api/child-login-api";
import { SpaceBackground } from "@/shared/components/space-background";
import { useI18n } from "@/shared/i18n/locale-data";
import { signInAsChild } from "@/shared/session/session-store";
import { ENTRY_BAR, EntryPlanets, LanguagePill } from "@/shared/components/child-entry-scene";
import "./child-login-page.css";

// The child's side of the sign-in QR (docs/contracts/child-login.md). The QR opens
// /<locale>/child-login#<code> on the child's own device. The code is taken from after the `#`, which
// no server ever sees, and wiped from the address at once, so it stays out of the history too. A
// good code signs the child in for this child only and opens their day. A used, expired or replaced
// one shows "This link has expired" (Figma "Child World · 6–8", section "1c · Entry · Expired link"),
// with the planets and the nav bar of the PIN screen. The logo is no link: there may be no account on
// this device. Not in the design: no "Try again" when the address has no code, as there is none to send.

type Step = "signing-in" | "expired";

/** Signs a child in with the QR code's link. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.childLogin;
  const navigate = useNavigate();
  // Read once, before the address is cleaned; kept in memory for "Try again".
  const code = useRef<string | null>(null);
  if (code.current === null) code.current = codeFromHash(window.location.hash) ?? "";
  const [step, setStep] = useState<Step>(code.current ? "signing-in" : "expired");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
  }, []);

  // The code works once, so each attempt is sent once, even when an effect runs twice.
  const sent = useRef(-1);
  useEffect(() => {
    const value = code.current;
    if (!value || sent.current === attempt) return;
    sent.current = attempt;
    void signInChild(value).then((result) => {
      if (!result.ok) {
        setStep("expired");
        return;
      }
      const { token, expiresAt, child } = result.data;
      signInAsChild(token, { id: child.id, displayName: child.name }, expiresAt);
      void navigate(`/${locale}/today`, { replace: true });
    });
  }, [attempt, locale, navigate]);

  function tryAgain() {
    setStep("signing-in");
    setAttempt((value) => value + 1);
  }

  const logo = LOGOS.dark[locale];

  return (
    <div className="child-world cw-pin" data-theme="dark">
      <PageTitle title={step === "expired" ? t.expiredTitle : t.pageTitle} />
      <SpaceBackground />
      <EntryPlanets />
      <header className={ENTRY_BAR}>
        <img src={logo.src} alt={dict.meta.title} className="h-[26px] w-auto tablet:h-8" />
        <LanguagePill />
      </header>
      <main className="relative flex min-h-full flex-col items-center justify-center px-6 pt-22 pb-10 tablet:pt-28">
        {step === "signing-in" ? (
          <p role="status" className="text-lg leading-7 font-bold">
            {t.signingIn}
          </p>
        ) : (
          <div className="cw-pin-glass flex w-full max-w-[342px] flex-col items-center gap-4 rounded-[28px] px-5 py-7 text-center tablet:max-w-[520px] tablet:gap-5 tablet:rounded-[32px] tablet:px-12 tablet:py-10 desktop:max-w-[560px]">
            <SleepingMoon />
            <div className="flex flex-col gap-2">
              <h1 className="text-2xl leading-8 font-bold rtl:leading-9 tablet:text-[32px] tablet:leading-10 tablet:rtl:leading-[48px]">
                {t.expiredTitle}
              </h1>
              <p className="leading-6 font-medium text-[var(--cw-pin-muted)] rtl:leading-[26px] tablet:text-lg tablet:leading-7 tablet:rtl:leading-8">
                {t.expiredBody}
              </p>
            </div>
            {code.current ? (
              <Button onClick={tryAgain} className="w-full tablet:w-[280px]">
                {t.tryAgain}
              </Button>
            ) : null}
            <p className="text-[13px] leading-5 font-medium text-[var(--cw-pin-muted)] tablet:text-sm tablet:leading-5">
              {t.expiredParent}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

/** Drawn the same in both languages, and never read out. */
const SNORE = "z z";

/** "Illustration · sleep moon + rocket in orbit": decoration only. */
function SleepingMoon() {
  return (
    <div aria-hidden="true" className="cw-sleep">
      <img src={moonUrl} alt="" className="cw-sleep-moon" />
      <span className="cw-sleep-z">{SNORE}</span>
      <span className="cw-sleep-orbit">
        <img src={rocketUrl} alt="" />
      </span>
    </div>
  );
}
