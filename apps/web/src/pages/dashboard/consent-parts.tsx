import { AlertBanner, Button } from "@tibyan/ui";
import { useId, useState } from "react";
import { Link } from "react-router";
import { type ApiResult } from "@/lib/api/client";
import {
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  EyeIcon,
  HandIcon,
  ShieldCheckIcon,
  TargetIcon,
  UserIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { DashboardDialog } from "./dashboard-dialog";

// The family's consent (Figma "tibyan v2", section 15 "Privacy and consent"): one choice for all
// the children, asked in a pop-up on the parent's first visit. Once given, the parent cannot withdraw
// it (team lead, 15/12).

/** The policy summary's five points, each with its 20px brand icon. */
const POINTS = [
  { key: "collect", Icon: UserIcon },
  { key: "why", Icon: TargetIcon },
  { key: "who", Icon: EyeIcon },
  { key: "keep", Icon: ClockIcon },
  { key: "choice", Icon: HandIcon },
] as const;

/** Where the privacy policy is. */
const policyPath = (locale: string) => `/${locale}/dashboard/privacy`;

/**
 * Policy summary: 12px apart, each point a brand icon, 12px, then a Label Small title over Body
 * Small text, 2px apart.
 */
function ConsentPoints() {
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
              {t.points[key].text}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** "Read the full privacy policy": the design's Link style (bold, underlined, text/link). */
function PolicyLink() {
  const { dict, locale } = useI18n();
  return (
    <Link
      to={policyPath(locale)}
      // Opened from the first-visit pop-up, the policy has no consent bar and goes back to it.
      state={{ fromChoice: true }}
      className={`-mx-1 self-start rounded-sm px-1 leading-6 font-bold text-link underline decoration-2 underline-offset-4 hover:bg-background active:bg-secondary ${FOCUS_RING}`}
    >
      {dict.consent.readPolicy}
    </Link>
  );
}

/** The shield in its 12% primary bubble, 56px. */
function ShieldBubble() {
  return (
    <span
      aria-hidden="true"
      className="grid size-14 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"
    >
      <ShieldCheckIcon className="size-6" />
    </span>
  );
}

/** The family's choice as the policy's bar shows it. */
export type ConsentView = { accepted: true; since?: string } | { accepted: false };

/**
 * Consent status: a 20px icon, 8px, then the status (Label Small) over its help (Body Small).
 * Accepted shows its date; a family that accepted without children has no date yet.
 */
export function ConsentStatus({ view }: { view: ConsentView }) {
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
    : t.notAccepted;
  const help = view.accepted ? t.featuresOn : t.featuresOffShort;
  return (
    // At least 14rem, so a button beside it goes under it rather than squeezing it.
    <div className="flex min-w-0 flex-1 basis-56 items-start gap-2">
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
    <DashboardDialog open={open} labelledBy={titleId} width="sm:max-w-[600px]">
      <ShieldBubble />
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
          {t.popupTitle}
        </h2>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{t.popupLead}</p>
      </div>
      <ConsentPoints />
      <PolicyLink />
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Button variant="secondary" onClick={onReject} disabled={saving}>
          {t.reject}
        </Button>
        <Button onClick={() => void accept()} loading={saving}>
          {t.accept}
        </Button>
      </div>
    </DashboardDialog>
  );
}
