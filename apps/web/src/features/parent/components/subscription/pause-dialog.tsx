import { type ReactNode, useId, useState } from "react";
import { useNavigate } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { formatMoney } from "@/shared/utils/money";
import { longDay } from "@/shared/utils/plans";
import { type Subscription, pausePlan } from "@/shared/api/subscription-api";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { DashboardDialog } from "@/shared/components/dashboard-dialog";
import {
  ActionFailed,
  DIALOG_TITLE,
  DIALOG_WIDTH,
  DialogButtons,
  Rows,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";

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

/** Pauses the plan for some months. */
export function PauseDialog({ plan, open, onClose }: PauseDialogProps) {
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

/** One choice of a list. */
export const RadioRow = ({ name, checked, onChange, children }: RadioRowProps) => (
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
