import { AlertBanner, Button, TextField, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import {
  CheckIcon,
  CircleCheckIcon,
  CircleXIcon,
  LayoutDashboardIcon,
  PauseIcon,
} from "@/shared/components/dashboard-icons";
import { formatMoney } from "@/shared/utils/money";
import { longDay, planName, priceParts, includedIn, itemText } from "@/shared/utils/plans";
import {
  type CancelReason,
  type Subscription,
  cancelPlan,
  pausePlan,
  resumePlan,
} from "@/shared/api/subscription-api";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { DashboardDialog } from "@/shared/components/dashboard-dialog";
import { leaveFlash } from "@/features/parent/utils/flash";
import {
  ActionFailed,
  CARD_CLASS,
  DANGER_LINK,
  DIALOG_TITLE,
  DIALOG_WIDTH,
  DialogButtons,
  Heading,
  Rows,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";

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

export function Component() {
  const home = useSubscriptionHome();
  const { subscription } = useBilling().billing;
  // The plan as it was when the parent came in: cancelling changes it, and an unpaid one ends
  const [plan] = useState(subscription);
  const [step, setStep] = useState<1 | 2 | 4>(1);

  if (!plan || (plan.status === "cancelled" && step !== 4)) {
    return <Navigate to={home} replace />;
  }
  if (step === 4) return <Done before={plan} />;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 lg:gap-8">
      {step === 1 ? (
        <WhatEnds plan={plan} onNext={() => setStep(2)} />
      ) : (
        <Why plan={plan} onCancelled={() => setStep(4)} />
      )}
    </div>
  );
}

/** Nothing is paid for the time now, so cancelling ends the plan at once (as the API does). */
const endsNow = ({ status }: Subscription) => status === "past_due" || status === "paused";

function Step({ number, children }: { number: 1 | 2; children: ReactNode }) {
  const t = useI18n().dict.subscription;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm leading-[22px] font-bold text-link">
        {fill(t.cancel.step, { step: String(number) })}
      </p>
      <div aria-hidden="true" className="mb-4 flex gap-2">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={`h-1.5 flex-1 rounded-full ${step <= number ? "bg-primary" : "bg-raised"}`}
          />
        ))}
      </div>
      {children}
    </div>
  );
}

function WhatEnds({ plan: current, onNext }: { plan: Subscription; onNext: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const c = t.cancel;
  const { catalog } = useBilling();
  const home = useSubscriptionHome();
  const id = useId();
  const [pausing, setPausing] = useState(false);
  const { plan, periodEnd, status, pausesAt } = current;
  const now = endsNow(current);
  const ends = [
    ...(plan.items
      ? plan.items
          .filter(({ kind }) => kind !== "children" && kind !== "unlimited_children")
          .map((item) => itemText(locale, t, item))
      : // The first line is the children
        includedIn(locale, t, plan).slice(1)),
    c.tasks,
  ];
  const smaller = catalog.plans
    .filter((item) => item.monthlyCents < plan.monthlyCents)
    .sort((a, b) => a.monthlyCents - b.monthlyCents)[0];
  const offers = [
    status === "active" && !pausesAt
      ? {
          key: "pause",
          Icon: PauseIcon,
          title: c.pauseTitle,
          body: c.pauseBody,
          action: (
            <Button variant="secondary" onClick={() => setPausing(true)}>
              {c.pauseOpen}
            </Button>
          ),
        }
      : undefined,
    smaller && !pausesAt
      ? {
          key: "smaller",
          Icon: LayoutDashboardIcon,
          title: c.smallerTitle,
          body: fill(smaller.children > 0 ? c.smallerBody : c.smallerPrice, {
            plan: planName(locale, t, smaller),
            amount: formatMoney(locale, smaller.monthlyCents, false),
            children: plural(locale, smaller.children, t.features.children),
          }),
          action: (
            <Link to={`${home}/plans`} className={buttonClasses("secondary")}>
              {c.seePlans}
            </Link>
          ),
        }
      : undefined,
  ].filter((offer) => offer !== undefined);

  return (
    <>
      <Step number={1}>
        <Heading title={c.title} intro={c.intro} />
      </Step>
      <section aria-labelledby={id} className={CARD_CLASS}>
        <h2 id={id} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
          {now ? c.endsNow : fill(c.endsOn, { date: longDay(locale, periodEnd) })}
        </h2>
        <ul className="flex flex-col gap-3">
          {ends.map((line) => (
            <li key={line} className="flex gap-3 leading-6 font-medium text-ink rtl:leading-7">
              <CircleXIcon className="mt-0.5 size-5 shrink-0 text-ink-muted" />
              {line}
            </li>
          ))}
        </ul>
        <p className="flex gap-3 rounded-2xl bg-success-tint p-4 leading-6 font-medium text-ink rtl:leading-7">
          <CheckIcon className="mt-0.5 size-5 shrink-0 text-success" />
          {now ? c.saved : c.until}
        </p>
      </section>
      {offers.length > 0 && (
        <section aria-labelledby={`${id}-could`} className="flex flex-col gap-4">
          <h2 id={`${id}-could`} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
            {c.could}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {offers.map((offer) => (
              <div
                key={offer.key}
                className="flex flex-col items-start gap-4 rounded-card border border-line bg-surface p-6"
              >
                <span
                  aria-hidden="true"
                  className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"
                >
                  <offer.Icon className="size-5" />
                </span>
                <div className="flex flex-1 flex-col gap-1">
                  <h3 className="leading-6 font-bold text-ink">{offer.title}</h3>
                  <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{offer.body}</p>
                </div>
                {offer.action}
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Link to={home} className={buttonClasses()}>
          {c.keep}
        </Link>
        <button type="button" onClick={onNext} className={DANGER_LINK}>
          {c.next}
        </button>
      </div>
      <PauseDialog plan={current} open={pausing} onClose={() => setPausing(false)} />
    </>
  );
}

type PauseDialogProps = { plan: Subscription; open: boolean; onClose: () => void };

/** The day a pause of some months would end: the API decides it again when the parent confirms. */
function pauseEnd(periodEnd: string, months: number): string {
  const date = new Date(periodEnd);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.toISOString();
}

function PauseDialog({ plan, open, onClose }: PauseDialogProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.pause;
  const { keep } = useBilling();
  const home = useSubscriptionHome();
  const navigate = useNavigate();
  const id = useId();
  const [months, setMonths] = useState(1);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const day = (iso: string) => longDay(locale, iso);
  const monthsText = (count: number) => plural(locale, count, t.custom.months);

  function close() {
    setFailed(false);
    onClose();
  }

  async function pause() {
    setBusy(true);
    setFailed(false);
    const result = await pausePlan(months);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    keep(result.data);
    // The subscription page says when it pauses and when it is back
    void navigate(home);
  }

  return (
    <DashboardDialog
      open={open}
      labelledBy={id}
      width={DIALOG_WIDTH}
      onEscape={busy ? undefined : close}
    >
      <h2 id={id} className={DIALOG_TITLE}>
        {p.title}
      </h2>
      {failed && <ActionFailed />}
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 leading-6 font-medium text-ink-muted">{p.intro}</legend>
        {[1, 2, 3].map((count) => (
          <RadioRow
            key={count}
            name={`${id}-months`}
            checked={months === count}
            onChange={() => setMonths(count)}
          >
            {fill(p.option, {
              months: monthsText(count),
              date: day(pauseEnd(plan.periodEnd, count)),
            })}
          </RadioRow>
        ))}
      </fieldset>
      <Rows
        rows={[
          { label: p.starts, value: day(plan.periodEnd) },
          {
            label: t.overview.nextPayment,
            value: fill(t.amountOn, {
              amount: formatMoney(locale, plan.plan.priceCents),
              date: day(pauseEnd(plan.periodEnd, months)),
            }),
          },
        ]}
      />
      <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">{p.note}</p>
      <DialogButtons
        confirm={fill(p.confirm, { months: monthsText(months) })}
        onConfirm={() => void pause()}
        cancel={p.back}
        onCancel={close}
        busy={busy}
      />
    </DashboardDialog>
  );
}

type RadioRowProps = {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
};

const RadioRow = ({ name, checked, onChange, children }: RadioRowProps) => (
  <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 leading-6 font-medium text-ink has-checked:border-primary has-checked:bg-secondary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
    <input
      type="radio"
      name={name}
      checked={checked}
      onChange={onChange}
      className="size-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-control bg-surface checked:border-[6px] checked:border-primary focus-visible:outline-none"
    />
    {children}
  </label>
);

function Why({ plan, onCancelled }: { plan: Subscription; onCancelled: () => void }) {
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

function Done({ before }: { before: Subscription }) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const c = t.cancel;
  const { keep } = useBilling();
  const home = useSubscriptionHome();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const now = endsNow(before);
  const date = longDay(locale, before.periodEnd);

  async function resume() {
    setBusy(true);
    setFailed(false);
    const result = await resumePlan();
    setBusy(false);
    if (!result.ok) return setFailed(true);
    keep(result.data);
    const next = result.data.subscription;
    if (next?.nextPaymentAt) {
      leaveFlash({
        title: t.overview.backTitle,
        body: fill(t.overview.backBody, {
          amount: formatMoney(locale, next.nextPaymentCents ?? 0),
          date: longDay(locale, next.nextPaymentAt),
        }),
      });
    }
    void navigate(home);
  }

  return (
    <section className={`${CARD_CLASS} mx-auto w-full max-w-xl`}>
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center self-center rounded-full bg-secondary text-primary"
      >
        <CircleCheckIcon className="size-7" />
      </span>
      <div role="status" className="flex flex-col items-center text-center">
        <Heading title={c.doneTitle} intro={now ? c.doneNow : fill(c.doneBody, { date })} />
      </div>
      {failed && <ActionFailed />}
      {!now && (
        <Rows
          rows={[
            { label: t.overview.accessEnds, value: date },
            { label: t.overview.nextPayment, value: c.none },
          ]}
        />
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Link to={home} className={buttonClasses()}>
          {t.review.goToPlan}
        </Link>
        {!now && (
          <Button variant="secondary" loading={busy} onClick={() => void resume()}>
            {t.overview.resume}
          </Button>
        )}
      </div>
    </section>
  );
}
