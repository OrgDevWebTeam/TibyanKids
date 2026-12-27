import { CircleCheckIcon, CircleXIcon } from "@/shared/components/dashboard-icons";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// The family's consent (Figma "tibyan v2", section 15 "Privacy and consent"): one choice for all
// the children, given on the sign-up form. Once given, the parent cannot withdraw it (team lead,
// 15/12).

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
