import { useId } from "react";
import { type ChildDetails } from "@/shared/api/children-api";
import { RotateCcwIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import { QrImage } from "./qr-image";
import { useChildLoginCode } from "@/features/parent/hooks/use-child-login-code";

// "Sign-in QR code" on Child Profile (Figma "Parent Dashboard", section 7, `248:10582`): the code
// the child scans with their own device, in a 200px box, and the note under it. As designed, the box
// is white with a dark code, and on the dark theme the page's colour with a light code (the pop-up's
// stays white). The API makes a code only for a child with the family's consent; without it the box
// says so.

/** The QR code that signs the child in. */
export function ChildQrCard({ child }: { child: ChildDetails }) {
  const { dict } = useI18n();
  const t = dict.childLogin;
  const titleId = useId();
  const { consent } = useDashboard();
  const active = child.status === "active";
  const { status, link, load } = useChildLoginCode(child.id, active);
  // A child just added waits a moment for the consent the family already gave.
  const refused =
    !active &&
    (consent.state.status === "failed" ||
      (consent.state.status === "ready" && consent.state.choice.state !== "accepted"));

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]"
    >
      <h2 id={titleId} className="text-xl leading-7 font-bold text-ink">
        {t.qrTitle}
      </h2>
      <div className="grid h-50 place-items-center rounded-2xl border border-line bg-white p-4 text-[#1a1238] [[data-theme=dark]_&]:bg-background [[data-theme=dark]_&]:text-ink">
        {refused ? (
          <p className="text-center leading-6">{t.needsConsent}</p>
        ) : status === "ready" ? (
          <QrImage
            value={link}
            label={t.qrLabel.replace("{name}", child.name)}
            className="size-38"
          />
        ) : status === "failed" ? (
          <div role="alert" className="flex flex-col items-center gap-3 text-center">
            <p className="leading-6">{t.failed}</p>
            <button
              type="button"
              onClick={() => void load()}
              className={`inline-flex min-h-control items-center rounded-button bg-primary px-4 leading-5 font-bold text-on-primary hover:brightness-105 ${FOCUS_RING}`}
            >
              {t.retry}
            </button>
          </div>
        ) : (
          <div
            role="status"
            aria-label={t.making}
            className="size-38 animate-pulse rounded-xl bg-[#ece9f6] motion-reduce:animate-none dark:bg-surface-muted"
          />
        )}
      </div>
      <p className="flex items-center gap-2 text-sm leading-5 font-medium text-link">
        <RotateCcwIcon className="size-4 shrink-0" />
        {t.changes}
      </p>
    </section>
  );
}
