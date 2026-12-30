import { Link } from "react-router";
import { CloseIcon, SparklesIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING, ROW_STATES } from "@/shared/components/frame-look";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { fill } from "@/shared/utils/auth-rules";

// The way to a bigger plan. The saving comes from the API's prices, 0: none.

/** The top bar's glass in the primary colour. No blur of its own: the bar's link could not cover the bar. */
const PRIMARY_GLASS = `bg-primary/90 text-on-primary shadow-[0_4px_14px_color-mix(in_srgb,var(--tibyan-primary)_35%,transparent),inset_0_1px_0_color-mix(in_srgb,var(--tibyan-sheen)_50%,transparent)] hover:bg-primary-hover active:bg-primary-active ${FOCUS_RING}`;
const TAG = "bg-warning-fill font-extrabold whitespace-nowrap text-on-fill";
/** Soft lights of the brand's colours, for the glass to blur. */
const LIGHTS =
  "bg-[radial-gradient(40%_160%_at_12%_0%,color-mix(in_srgb,var(--tibyan-primary)_38%,transparent),transparent),radial-gradient(34%_160%_at_62%_100%,color-mix(in_srgb,var(--tibyan-info-fill)_34%,transparent),transparent),radial-gradient(36%_180%_at_92%_20%,color-mix(in_srgb,var(--tibyan-primary)_32%,transparent),transparent)]";

/** The bar above the page: a press anywhere on it opens the plans, but for its close button. */
export function OfferBar({ saving, onClose }: { saving: number; onClose: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.planLimit.offer;
  const percent = formatNumber(locale, saving);
  return (
    <section aria-label={t.label} className="relative isolate">
      <div aria-hidden="true" className={`absolute inset-0 -z-10 ${LIGHTS}`} />
      {/* The glass fills the bar, from side to side */}
      <div className="bg-surface/45 backdrop-blur-md backdrop-saturate-150">
        <div className="flex min-h-11 flex-wrap items-center justify-center gap-x-3 gap-y-1 py-1.5 ps-4 pe-14 text-center text-sm leading-5 lg:px-16">
          {saving > 0 && (
            <span className={`-rotate-2 rounded-md px-2.5 py-0.5 ${TAG}`}>
              <span className="md:hidden">{fill(t.tag, { percent })}</span>
              <span className="max-md:hidden">{fill(t.saving, { percent })}</span>
            </span>
          )}
          {/* Up to a tablet there is room for the saving or for these words */}
          <p className={`font-bold ${saving > 0 ? "max-lg:sr-only" : ""}`}>{t.text}</p>
          <Link
            to={`/${locale}/dashboard/subscription/plans`}
            className={`inline-flex min-h-7 items-center rounded-full px-4 font-bold whitespace-nowrap after:absolute after:inset-0 ${PRIMARY_GLASS}`}
          >
            {dict.planLimit.seePlans}
          </Link>
        </div>
        <button
          type="button"
          aria-label={t.close}
          onClick={onClose}
          className={`absolute inset-y-0 end-2 my-auto grid size-10 place-items-center rounded-full lg:end-6 ${ROW_STATES} ${FOCUS_RING}`}
        >
          <CloseIcon />
        </button>
      </div>
    </section>
  );
}

/** The button in the top bar. A phone has no room for it: its menu leads to the plans. */
export function OfferButton({ free, saving }: { free: boolean; saving: number }) {
  const { dict, locale } = useI18n();
  return (
    <Link
      to={`/${locale}/dashboard/subscription/plans`}
      className={`relative hidden h-10 items-center gap-2 rounded-full px-4 leading-6 font-bold md:inline-flex lg:h-12 lg:px-5 ${PRIMARY_GLASS}`}
    >
      <SparklesIcon className="size-5 shrink-0" />
      {free ? dict.planLimit.subscribe : dict.planLimit.offer.upgrade}{" "}
      {saving > 0 && (
        <span
          className={`absolute inset-x-0 -top-2.5 mx-auto w-fit rounded-full px-2 text-xs leading-4 ${TAG}`}
        >
          {fill(dict.planLimit.offer.tag, { percent: formatNumber(locale, saving) })}
        </span>
      )}
    </Link>
  );
}
