import {
  type Range,
  COUPON_UNITS,
  newCode,
  type CouponDraft,
} from "@/features/admin/utils/coupons";
import { Button } from "@tibyan/ui";
import { SparklesIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { Amount, type NumberFields } from "@/features/admin/components/plan-fields";
import { FIELD } from "./coupon-look";

type CouponCodeProps = {
  badCode: boolean | undefined;
  id: string;
  limits: Record<"code" | "percent" | "duration" | "families", Range>;
  draft: CouponDraft;
  set: (next: Partial<CouponDraft>) => void;
};

/** The code, typed or made up. */
export function CouponCode({ badCode, id, limits, draft, set }: CouponCodeProps) {
  const { dict } = useI18n();
  const t = dict.admin.coupons;
  return (
    <div className="flex flex-wrap gap-2">
      <input
        aria-label={t.code}
        aria-invalid={badCode ? true : undefined}
        aria-describedby={badCode ? `${id}-code` : undefined}
        dir="ltr"
        autoComplete="off"
        maxLength={limits.code[1]}
        value={draft.code}
        className={`${FIELD} w-56 border-2 border-dashed text-center text-base! font-extrabold! tracking-widest uppercase`}
        onChange={(event) => set({ code: event.target.value.toUpperCase() })}
      />
      <Button
        type="button"
        variant="secondary"
        className="min-h-10! text-sm!"
        onClick={() => set({ code: newCode() })}
      >
        <SparklesIcon className="size-4" />
        {t.generate}
      </Button>
    </div>
  );
}

type CouponDurationProps = {
  draft: CouponDraft;
  limits: Record<"code" | "percent" | "duration" | "families", Range>;
  editing: NumberFields;
  set: (next: Partial<CouponDraft>) => void;
};

/** How long the coupon can be used. */
export function CouponDuration({ draft, limits, editing, set }: CouponDurationProps) {
  const { dict } = useI18n();
  const t = dict.admin.coupons;
  return (
    <>
      <Amount
        field="coupon.duration"
        label={t.duration}
        value={draft.count}
        range={limits.duration}
        editing={editing}
        onChange={(count) => set({ count: count ?? "" })}
      />
      <select
        aria-label={t.unit}
        className={`${FIELD} h-9 px-2`}
        value={draft.unit}
        onChange={(event) =>
          set({
            unit: COUPON_UNITS.find((unit) => unit === event.target.value) ?? draft.unit,
          })
        }
      >
        {COUPON_UNITS.map((unit) => (
          <option key={unit} value={unit}>
            {t.unitNames[unit]}
          </option>
        ))}
      </select>
    </>
  );
}
