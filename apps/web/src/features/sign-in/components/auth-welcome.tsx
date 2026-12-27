import type { RefObject, CSSProperties, ReactNode } from "react";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { Link } from "react-router";
import {
  type GuideLine,
  type GuidePose,
  GuideScene,
} from "@/features/sign-in/components/guide-scene";
import type { View } from "@/features/sign-in/components/form-basics";

type WelcomeTextProps = {
  welcomeRef: RefObject<HTMLDivElement | null>;
  isSignup: boolean;
  t: Dictionary["auth"];
  isForgot: boolean;
  pose: GuidePose;
  line: GuideLine | undefined;
};

/** The welcome beside the form, by what the visitor is doing. */
export function WelcomeText({ welcomeRef, isSignup, t, isForgot, pose, line }: WelcomeTextProps) {
  return (
    <div ref={welcomeRef} className="auth-panel auth-panel-welcome">
      <div className="auth-welcome">
        <div className="auth-welcome-text">
          <p className="auth-welcome-title">
            {isSignup
              ? t.welcomeSignupTitle
              : isForgot
                ? t.forgot.welcomeTitle
                : t.welcomeLoginTitle}
          </p>
          <p className="auth-welcome-body">
            {isSignup ? t.welcomeSignupBody : isForgot ? t.forgot.welcomeBody : t.welcomeLoginBody}
          </p>
        </div>
        <GuideScene pose={pose} line={line} />
      </div>
    </div>
  );
}

type OtherWayProps = {
  formPanelRef: RefObject<HTMLDivElement | null>;
  view: View;
  shown: { view: View; way: number };
  panel: ReactNode;
  isForgot: boolean;
  isSignup: boolean;
  t: Dictionary["auth"];
  planSearch: string;
  isSetup: boolean;
};

/** The link to the other page: sign up or log in. */
export function OtherWay({
  formPanelRef,
  view,
  shown,
  panel,
  isForgot,
  isSignup,
  t,
  planSearch,
  isSetup,
}: OtherWayProps) {
  const { locale, dict } = useI18n();
  return (
    <div ref={formPanelRef} className="auth-panel auth-panel-form">
      <div key={view} className="auth-content" style={{ "--auth-way": shown.way } as CSSProperties}>
        {panel}
        {/* The design has no "Don't have an account?" line on the code and forgotten-password
                  screens. */}
        {view !== "success" &&
          view !== "signup-code" &&
          view !== "login-code" &&
          view !== "google-signup" &&
          !isForgot && (
            <p className="auth-foot">
              <span>{isSignup ? t.haveAccount : t.noAccount}</span>
              <Link
                className="auth-link"
                to={`/${locale}/${isSignup ? "sign-in" : "sign-up"}${planSearch}`}
              >
                {isSignup ? t.loginLink : t.signupLink}
              </Link>
            </p>
          )}
        {isSetup && view !== "forgot-done" && (
          <p className="auth-foot">
            <span>{dict.auth.setup.already}</span>
            <Link className="auth-link" to={`/${locale}/sign-in`}>
              {t.loginLink}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
