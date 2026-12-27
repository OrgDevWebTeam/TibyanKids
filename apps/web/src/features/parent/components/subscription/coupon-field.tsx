import { Button, TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import { CheckIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiError } from "@/shared/api/client";
import { TEXT_LINK } from "./parts";

type Props = {
  /** What the coupon that is there does. Without it there is a field to type one. */
  applied?: string | null | undefined;
  /** Adds the coupon, or takes it away without a code. Gives back why not. */
  apply: (code: string | undefined) => Promise<ApiError | undefined>;
};

/** A coupon's code. The API says what it takes off, before anything is paid. */
export function CouponField({ applied, apply }: Props) {
  const { coupon: t } = useI18n().dict.subscription.review;
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const id = useId();

  async function send(next: string | undefined) {
    setBusy(true);
    setError(undefined);
    const problem = await apply(next);
    setBusy(false);
    if (!problem) return setCode("");
    const reasons: Record<string, string> = {
      coupon_used: t.used,
      coupon_used_up: t.usedUp,
      coupon_not_yours: t.notYours,
      coupon_other_plan: t.otherPlan,
      coupon_invalid: t.invalid,
    };
    setError(
      reasons[problem.code ?? ""] ?? (next && problem.kind === "invalid" ? t.invalid : t.failed),
    );
  }

  if (applied)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-success-tint px-4 py-3">
        <p role="status" className="flex items-center gap-2 text-sm font-bold text-success">
          <CheckIcon className="size-4 shrink-0" />
          {applied}
        </p>
        <button
          type="button"
          disabled={busy}
          className={TEXT_LINK}
          onClick={() => void send(undefined)}
        >
          {t.remove}
        </button>
        {error && (
          <p role="alert" className="w-full text-sm font-bold text-danger">
            {error}
          </p>
        )}
      </div>
    );
  return (
    <form
      noValidate
      className="flex items-start gap-2 [&>div]:flex-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.trim()) void send(code.trim());
      }}
    >
      <TextField
        id={`${id}-coupon`}
        label={t.label}
        dir="ltr"
        autoComplete="off"
        maxLength={20}
        value={code}
        {...(error ? { error } : {})}
        className="uppercase"
        onChange={(event) => setCode(event.target.value)}
      />
      <Button type="submit" variant="secondary" loading={busy} className="mt-8">
        {t.apply}
      </Button>
    </form>
  );
}
