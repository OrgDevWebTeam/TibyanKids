import { Button } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
import { codeFromHash, signInChild } from "@/features/children/child-login-api";
import "@/features/story/child-world.css";
import { SpaceBackground } from "@/features/story/space-background";
import { useI18n } from "@/i18n/locale-data";
import { signInAsChild } from "@/lib/session/session-store";

// The child's side of the sign-in QR (docs/contracts/child-login.md). The QR opens
// /<locale>/child-login#<code> on the child's own device. The code is taken from after the `#`, which
// no server ever sees, and wiped from the address at once, so it stays out of the history too. A
// good code signs the child in for this child only and opens their day. A used, expired or replaced
// one shows "This link has expired" (Figma "Child World · 6–8", section "1c · Entry · Expired link").

type Step = "signing-in" | "expired";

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

  return (
    <div className="child-world relative flex min-h-dvh flex-col" data-theme="dark">
      <PageTitle title={step === "expired" ? t.expiredTitle : t.pageTitle} />
      <SpaceBackground />
      <main className="relative z-10 flex flex-1 items-center justify-center p-6">
        {step === "signing-in" ? (
          <p role="status" className="text-lg leading-7 font-bold text-[#f3f0ff]">
            {t.signingIn}
          </p>
        ) : (
          <div className="flex w-full max-w-[480px] flex-col items-center gap-4 rounded-card border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.06)] p-8 text-center text-[#f3f0ff] backdrop-blur-[17.5px]">
            <h1 className="text-2xl leading-8 font-bold">{t.expiredTitle}</h1>
            <p className="leading-6 text-[#cfc6f5]">{t.expiredBody}</p>
            {code.current ? (
              <Button variant="fun" onClick={tryAgain}>
                {t.tryAgain}
              </Button>
            ) : null}
            <p className="text-sm leading-5 text-[#a99bdb]">{t.expiredParent}</p>
          </div>
        )}
      </main>
    </div>
  );
}
