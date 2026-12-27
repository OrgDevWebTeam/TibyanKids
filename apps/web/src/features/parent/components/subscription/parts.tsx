import { AlertBanner, Button, type ButtonVariant } from "@tibyan/ui";
import { type ReactNode } from "react";
import { Link, useOutletContext } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { ArrowBackIcon, CheckIcon } from "@/shared/components/dashboard-icons";
import { fill } from "@/shared/utils/auth-rules";
import { formatMoney } from "@/shared/utils/money";
import { formatNumber } from "@/shared/i18n/format";
import { FOCUS_RING } from "@/shared/components/frame-look";
import {
  type Billing,
  type Catalog,
  type Payment,
  type PaymentMethod,
} from "@/shared/api/subscription-api";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { type ChildDetails } from "@/shared/api/children-api";
import { CARD, RAISED } from "@/shared/components/settings-look";

// What the Subscription pages share (Figma "Parent Dashboard", sections 12, 12A and 12B): the heading
// with its way back, the white cards, and the lilac box of label and value rows.

export type BillingContext = {
  billing: Billing;
  catalog: Catalog;
  kids: ChildDetails[];
  /** Keeps what the API answered after a change. */
  keep: (billing: Billing) => void;
};

/** The family's billing, shared by the subscription pages. */
export const useBilling = () => useOutletContext<BillingContext>();

/** The address of the subscription pages. */
export const useSubscriptionHome = () => `/${useI18n().locale}/dashboard/subscription`;

/** The card that is used first. */
export const defaultMethod = (billing: Billing): PaymentMethod | undefined =>
  billing.methods.find((method) => method.isDefault);

export const CARD_CLASS = `flex flex-col gap-6 ${CARD} ${RAISED}`;
export const TEXT_LINK = `min-h-11 rounded-sm px-1 leading-6 font-bold text-link underline-offset-4 hover:underline disabled:text-ink-disabled ${FOCUS_RING}`;
export const DANGER_LINK = `min-h-11 rounded-sm px-1 leading-6 font-bold text-danger underline-offset-4 hover:underline ${FOCUS_RING}`;

type HeadingProps = {
  title: string;
  intro?: string;
  /** Where Back goes, and what it says. */
  back?: { to: string; label: string };
};

/** The page's title, with the way back. */
export function Heading({ title, intro, back }: HeadingProps) {
  return (
    <div className="flex flex-col items-start gap-4">
      <PageTitle title={title} />
      {back && (
        <Link
          to={back.to}
          className={`inline-flex min-h-11 items-center gap-2 rounded-sm leading-6 font-bold text-link hover:underline ${FOCUS_RING}`}
        >
          <ArrowBackIcon className="size-5 rtl:-scale-x-100" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-1">
        <h1 className="text-[1.75rem] leading-9 font-bold text-ink lg:text-[2rem] lg:leading-10 rtl:leading-11 lg:rtl:leading-12">
          {title}
        </h1>
        {intro && <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{intro}</p>}
      </div>
    </div>
  );
}

export type Row = { label: string; value: ReactNode } | false | "" | null | undefined;

/** The lilac box: a label at the start of each row and its value at the end. */
export function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="flex flex-col gap-3 rounded-2xl bg-background p-4">
      {rows.map(
        (row) =>
          row && (
            <div
              key={row.label}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5"
            >
              <dt className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
                {row.label}
              </dt>
              <dd className="text-sm leading-[22px] font-bold text-ink rtl:leading-6">
                {row.value}
              </dd>
            </div>
          ),
      )}
    </dl>
  );
}

/** What a plan has, a tile for each line. */
export function Included({ lines }: { lines: string[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {lines.map((line) => {
        return (
          <li
            key={line}
            className="flex items-center gap-3 rounded-2xl bg-background p-4 text-sm leading-[22px] font-bold text-ink sm:flex-col sm:items-start rtl:leading-6"
          >
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary"
            >
              <CheckIcon className="size-5" />
            </span>
            {line}
          </li>
        );
      })}
    </ul>
  );
}

/** "PayPal (sa•••@example.com)" or "Visa •••• 1234". */
export const methodText = (t: Dictionary["subscription"], method: PaymentMethod) =>
  method.provider !== "paypal"
    ? method.label
    : t.paypalNamed.replace("{account}", () => method.label);

/** The same on the page, or that there is none. */
export function MethodName({ method }: { method?: PaymentMethod }) {
  const t = useI18n().dict.subscription;
  if (!method) return t.noMethod;
  return <bdi dir={method.provider === "paypal" ? undefined : "ltr"}>{methodText(t, method)}</bdi>;
}

/** The API's "PayPal (sa•••@example.com)", with PayPal's name as this language writes it. */
export const paidWithText = (t: Dictionary["subscription"], text: string) =>
  text.replace(/^PayPal\b/, t.paypal.title);

/** "Coupon WELCOME · 50% off" */
export const couponText = (
  locale: "en" | "ar",
  t: Dictionary["subscription"],
  coupon: { code: string; percent: number },
) => fill(t.receipts.coupon, { code: coupon.code, percent: formatNumber(locale, coupon.percent) });

/** What a coupon did to a payment: the price without it, and what it took off. */
export const couponRows = (
  locale: "en" | "ar",
  t: Dictionary["subscription"],
  { coupon, amountCents }: Pick<Payment, "coupon" | "amountCents">,
): Row[] =>
  coupon
    ? [
        { label: t.receipts.price, value: formatMoney(locale, amountCents + coupon.offCents) },
        { label: couponText(locale, t, coupon), value: formatMoney(locale, -coupon.offCents) },
      ]
    : [];

/** Says that it did not work. */
export function ActionFailed({ children }: { children?: ReactNode }) {
  const t = useI18n().dict.subscription;
  return <AlertBanner tone="danger">{children ?? t.overview.actionFailed}</AlertBanner>;
}

type DialogButtonsProps = {
  confirm: string;
  onConfirm: () => void;
  cancel: string;
  onCancel: () => void;
  busy?: boolean;
  variant?: ButtonVariant;
};

/** A pop-up's two buttons: the action, and the way out. One above the other on a phone. */
export function DialogButtons({
  confirm,
  onConfirm,
  cancel,
  onCancel,
  busy = false,
  variant = "primary",
}: DialogButtonsProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Button variant={variant} loading={busy} onClick={onConfirm}>
        {confirm}
      </Button>
      <Button variant="ghost" disabled={busy} onClick={onCancel}>
        {cancel}
      </Button>
    </div>
  );
}

export const DIALOG_TITLE = "text-2xl leading-8 font-bold text-ink rtl:leading-9";
export const DIALOG_WIDTH = "sm:max-w-[560px]";
