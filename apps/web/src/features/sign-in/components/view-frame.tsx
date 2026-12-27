import type { ReactNode } from "react";
import { ArrowBackIcon } from "@/shared/components/sign-in-icons";

/** One of the form panel's screens, with its title, entering with a short slide. */
export function ViewFrame({
  title,
  sub,
  titleFocus,
  badge,
  back,
  children,
}: {
  title: string;
  sub?: string;
  titleFocus?: boolean;
  badge?: ReactNode;
  /** The arrow above the title (sign up, step 2): its accessible name, and where it goes. */
  back?: { label: string; onClick: () => void; disabled?: boolean };
  children?: ReactNode;
}) {
  return (
    <section className="auth-view" aria-labelledby="auth-view-title">
      {back && (
        <button
          type="button"
          className="auth-back"
          aria-label={back.label}
          disabled={back.disabled}
          onClick={back.onClick}
        >
          <ArrowBackIcon className="auth-icon auth-flip" />
        </button>
      )}
      {badge}
      <h2 id="auth-view-title" className="auth-view-title" tabIndex={titleFocus ? -1 : undefined}>
        {title}
      </h2>
      {sub && <p className="auth-view-sub">{sub}</p>}
      {children}
    </section>
  );
}
