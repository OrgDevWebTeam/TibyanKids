import { AlertBanner, Button } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { type ApiResult } from "@/lib/api/client";
import {
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  EyeIcon,
  HandIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TargetIcon,
  UserIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";

// The family's consent (Figma "tibyan v2", section 15 "Privacy and consent"): one choice for all
// the children, asked in a pop-up on the parent's first visit and kept in the parent profile.

/** The policy summary's five points, each with its 20px brand icon. */
const POINTS = [
  { key: "collect", Icon: UserIcon },
  { key: "why", Icon: TargetIcon },
  { key: "who", Icon: EyeIcon },
  { key: "keep", Icon: ClockIcon },
  { key: "choice", Icon: HandIcon },
] as const;

/** Where the privacy policy is, for links from the pop-up, the card and the policy's own pages. */
export const policyPath = (locale: string) => `/${locale}/dashboard/privacy`;

/**
 * Policy summary: 12px apart, each point a brand icon, 12px, then a Label Small title over Body
 * Small text, 2px apart. Once the parent has chosen, "Your choice" says the choice can change.
 */
export function ConsentPoints({ answered = false }: { answered?: boolean }) {
  const { dict } = useI18n();
  const t = dict.consent;
  return (
    <ul className="flex flex-col gap-3">
      {POINTS.map(({ key, Icon }) => (
        <li key={key} className="flex items-start gap-3">
          <Icon className="size-5 shrink-0 text-primary" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm leading-5 font-bold text-ink rtl:leading-[22px]">
              {t.points[key].title}
            </span>
            <span className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {answered && key === "choice" ? t.choiceAnswered : t.points[key].text}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** "Read the full privacy policy": the design's Link style (bold, underlined, text/link). */
export function PolicyLink({ fromChoice = false }: { fromChoice?: boolean }) {
  const { dict, locale } = useI18n();
  return (
    <Link
      to={policyPath(locale)}
      // Opened from the first-visit pop-up, the policy has no consent bar and goes back to it.
      state={fromChoice ? { fromChoice: true } : undefined}
      className={`self-start rounded-sm leading-6 font-bold text-link underline decoration-2 underline-offset-4 ${FOCUS_RING}`}
    >
      {dict.consent.readPolicy}
    </Link>
  );
}

/** The shield in its 12% primary bubble: 56px in the pop-ups, 40px on the card. */
export function ShieldBubble({ size }: { size: "dialog" | "card" }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-primary/12 text-primary ${size === "dialog" ? "size-14" : "size-10"}`}
    >
      <ShieldCheckIcon className={size === "dialog" ? "size-6" : "size-5"} />
    </span>
  );
}

/** The family's choice as the card and the policy's bar show it. */
export type ConsentView = { accepted: true; since?: string } | { accepted: false };

/**
 * Consent status: a 20px icon, 8px, then the status (Label Small) over its help (Body Small).
 * Accepted shows its date; a family that accepted without children has no date yet. Not accepted,
 * the policy's bar says it in fewer words than the card.
 */
export function ConsentStatus({ view, short = false }: { view: ConsentView; short?: boolean }) {
  const { dict, locale } = useI18n();
  const t = dict.consent;
  // "2 Dec 2026" ("2 ديسمبر 2026"), day first in both languages as the design writes it.
  const part = (since: string, options: Intl.DateTimeFormatOptions) =>
    formatDate(locale, new Date(since), options);
  const status = view.accepted
    ? view.since
      ? t.acceptedOn.replace(
          "{date}",
          `${part(view.since, { day: "numeric" })} ${part(view.since, { month: "short" })} ${part(view.since, { year: "numeric" })}`,
        )
      : t.accepted
    : short
      ? t.notAccepted
      : t.featuresOff;
  const help = view.accepted ? t.featuresOn : short ? t.featuresOffShort : t.featuresOffHelp;
  return (
    <div className="flex min-w-0 flex-1 items-start gap-2">
      {view.accepted ? (
        <CircleCheckIcon className="size-5 shrink-0 text-success" />
      ) : (
        <CircleXIcon className="size-5 shrink-0 text-ink-muted" />
      )}
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm leading-5 font-bold text-ink rtl:leading-[22px]">{status}</span>
        <span className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
          {help}
        </span>
      </div>
    </div>
  );
}

/** Why a decision failed, in words the parent can act on. */
function failureText(t: { failed: string; verifyEmail: string }, result: ApiResult<void>) {
  if (result.ok) return undefined;
  // The API records consent only for a verified email (403).
  return result.error.kind === "forbidden" ? t.verifyEmail : t.failed;
}

type ConsentDialogProps = {
  open: boolean;
  labelledBy: string;
  width: string;
  /** Escape closes the dialog only when it may be closed; the first-visit pop-up may not. */
  onEscape?: () => void;
  children: ReactNode;
};

/**
 * The section's pop-ups: the surface, card radius, a subtle border and Elevation/4, over the 60%
 * scrim, 24px padding and 16px between blocks. A native modal <dialog>: the browser keeps focus
 * inside and makes the page behind inert. On phones it sits at the bottom, the full width.
 */
function ConsentDialog({ open, labelledBy, width, onEscape, children }: ConsentDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onEscape?.();
      }}
      className={[
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] rounded-card border border-line bg-surface p-0 text-ink",
        "max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none",
        "shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_4px_12px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]",
        "backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]",
        "motion-safe:open:animate-dialog-in motion-reduce:open:animate-fade-in",
        width,
      ].join(" ")}
    >
      {open && <div className="flex flex-col gap-4 p-6">{children}</div>}
    </dialog>
  );
}

/**
 * The consent pop-up (row 0): on the parent's first visit, and from "Review and accept". The parent
 * must choose: there is no close button, and Escape does nothing. Reject is Secondary and Accept
 * Primary, side by side and as wide as each other.
 */
export function ChoicePopup({
  open,
  onAccept,
  onReject,
}: {
  open: boolean;
  onAccept: () => Promise<ApiResult<void>>;
  onReject: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.consent;
  const titleId = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function accept() {
    setSaving(true);
    setError(undefined);
    const result = await onAccept();
    setSaving(false);
    setError(failureText(t, result));
  }

  return (
    <ConsentDialog open={open} labelledBy={titleId} width="sm:max-w-[600px]">
      <ShieldBubble size="dialog" />
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
          {t.popupTitle}
        </h2>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{t.popupLead}</p>
      </div>
      <ConsentPoints />
      <PolicyLink fromChoice />
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Button variant="secondary" onClick={onReject} disabled={saving}>
          {t.reject}
        </Button>
        <Button onClick={() => void accept()} loading={saving}>
          {t.accept}
        </Button>
      </div>
    </ConsentDialog>
  );
}

const WITHDRAW_POINTS = [
  { key: "stops", Icon: UserIcon },
  { key: "sessions", Icon: CircleXIcon },
  { key: "learning", Icon: SparklesIcon },
  { key: "again", Icon: RotateCcwIcon },
] as const;

/**
 * Withdraw confirmation (row 3): what happens next, then Cancel and Withdraw consent, both
 * Secondary. The design lets the parent keep what was collected; the API deletes the children's
 * photos and recordings when consent is withdrawn, so the dialog says so instead of asking.
 */
export function WithdrawDialog({
  open,
  onClose,
  onWithdraw,
}: {
  open: boolean;
  onClose: () => void;
  onWithdraw: () => Promise<ApiResult<void>>;
}) {
  const { dict } = useI18n();
  const t = dict.consent;
  const titleId = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function withdraw() {
    setSaving(true);
    setError(undefined);
    const result = await onWithdraw();
    setSaving(false);
    if (result.ok) return onClose();
    setError(failureText(t, result));
  }

  return (
    <ConsentDialog
      open={open}
      labelledBy={titleId}
      width="sm:max-w-[520px]"
      onEscape={saving ? undefined : onClose}
    >
      <ShieldBubble size="dialog" />
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
          {t.withdrawTitle}
        </h2>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{t.withdrawLead}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {WITHDRAW_POINTS.map(({ key, Icon }) => (
          <li
            key={key}
            className="flex items-start gap-2 leading-6 font-medium text-ink rtl:leading-7"
          >
            <Icon className="mt-1 size-4 shrink-0 text-primary rtl:mt-1.5" />
            {t.withdrawPoints[key]}
          </li>
        ))}
      </ul>
      <p className="text-sm leading-5 font-bold text-ink rtl:leading-[22px]">{t.withdrawDeletes}</p>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t.cancel}
        </Button>
        <Button variant="secondary" onClick={() => void withdraw()} loading={saving}>
          {t.withdraw}
        </Button>
      </div>
    </ConsentDialog>
  );
}
