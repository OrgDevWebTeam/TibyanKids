import { AlertBanner, Button, TextField, buttonClasses } from "@tibyan/ui";
import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { formatMoney } from "@/shared/utils/money";
import { longDay, planName, priceParts } from "@/shared/utils/plans";
import { type CancelReason, type Subscription, cancelPlan } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { DashboardDialog } from "@/shared/components/dashboard-dialog";
import {
  CARD_CLASS,
  DIALOG_TITLE,
  DIALOG_WIDTH,
  DialogButtons,
  Heading,
  Rows,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";
import { endsNow, Step } from "./cancel-steps";
import { RadioRow } from "./pause-dialog";

// Cancelling (Figma "Parent Dashboard", section 12A, steps 1 to 4): what ends and when, with a
// pause or a smaller plan instead; why, which is optional; the pop-up that asks once more; and the
// confirmation. "Keep my plan" is on every step.

const REASONS = [
  "too_expensive",
  "not_used",
  "missing_something",
  "not_working",
  "other",
] as const satisfies readonly CancelReason[];

const MAX_DETAILS = 500;

export function Why({ plan, onCancelled }: { plan: Subscription; onCancelled: () => void }) {
  const t = useI18n().dict.subscription;
  const c = t.cancel;
  const home = useSubscriptionHome();
  const id = useId();
  const [reason, setReason] = useState<CancelReason>();
  const [details, setDetails] = useState("");
  const [asking, setAsking] = useState<"with" | "without">();
  const heading = useRef<HTMLFieldSetElement>(null);
  // The button that opened this step is gone: the keyboard goes on from here
  useEffect(() => heading.current?.focus(), []);

  return (
    <>
      <Step number={2}>
        <Heading title={c.whyTitle} intro={c.whyIntro} />
      </Step>
      <section className={CARD_CLASS}>
        <fieldset
          ref={heading}
          tabIndex={-1}
          className="flex flex-col gap-3 focus-visible:outline-none"
        >
          <legend className="sr-only">{c.whyTitle}</legend>
          {REASONS.map((item) => (
            <RadioRow
              key={item}
              name={`${id}-reason`}
              checked={reason === item}
              onChange={() => setReason(item)}
            >
              {c.reasons[item]}
            </RadioRow>
          ))}
        </fieldset>
        <TextField
          id={`${id}-more`}
          label={c.more}
          note={c.optional}
          maxLength={MAX_DETAILS}
          value={details}
          onChange={(event) => setDetails(event.target.value)}
        />
      </section>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Button onClick={() => setAsking("with")}>{c.continue}</Button>
        <Button variant="secondary" onClick={() => setAsking("without")}>
          {c.skip}
        </Button>
        <Link to={home} className={buttonClasses("ghost")}>
          {c.keep}
        </Link>
      </div>
      <ConfirmDialog
        plan={plan}
        open={asking !== undefined}
        reason={asking === "with" ? reason : undefined}
        details={asking === "with" ? details.trim() : ""}
        onClose={() => setAsking(undefined)}
        onCancelled={onCancelled}
      />
    </>
  );
}

type ConfirmDialogProps = {
  plan: Subscription;
  open: boolean;
  reason?: CancelReason;
  details: string;
  onClose: () => void;
  onCancelled: () => void;
};

function ConfirmDialog({
  plan: current,
  open,
  reason,
  details,
  onClose,
  onCancelled,
}: ConfirmDialogProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const c = t.cancel;
  const { keep } = useBilling();
  const home = useSubscriptionHome();
  const navigate = useNavigate();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { plan, periodEnd } = current;
  const now = endsNow(current);
  const name = planName(locale, t, plan);

  async function confirm() {
    setBusy(true);
    setFailed(false);
    const result = await cancelPlan(reason, details);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    // First, so the page does not see a cancelled plan on step 2 and leave
    onCancelled();
    keep(result.data);
  }

  return (
    <DashboardDialog
      open={open}
      labelledBy={id}
      width={DIALOG_WIDTH}
      onEscape={busy ? undefined : onClose}
    >
      <h2 id={id} className={DIALOG_TITLE}>
        {fill(c.confirmTitle, { plan: name })}
      </h2>
      {failed && (
        <AlertBanner tone="danger" title={c.failedTitle}>
          {c.failedBody}
        </AlertBanner>
      )}
      <Rows
        rows={[
          {
            label: t.history.plan,
            value: fill(c.planValue, {
              plan: name,
              amount: formatMoney(locale, plan.priceCents),
              per: priceParts(locale, t, plan).per,
            }),
          },
          !now && { label: t.overview.accessEnds, value: longDay(locale, periodEnd) },
          { label: t.overview.nextPayment, value: t.noneCharged },
        ]}
      />
      <p className="leading-6 font-medium text-ink-muted rtl:leading-7">
        {now ? c.saved : fill(c.resumeBefore, { date: longDay(locale, periodEnd) })}
      </p>
      <DialogButtons
        confirm={failed ? t.tryAgain : c.confirm}
        onConfirm={() => void confirm()}
        cancel={c.keep}
        onCancel={() => void navigate(home)}
        busy={busy}
        variant="danger"
      />
    </DashboardDialog>
  );
}
