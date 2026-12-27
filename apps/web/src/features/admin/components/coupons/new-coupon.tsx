import { useId, useState, type ReactNode } from "react";
import { Button } from "@tibyan/ui";
import {
  COUPON_UNITS,
  newCode,
  readCoupon,
  type CouponDraft,
  type CouponList,
} from "@/features/admin/utils/coupons";
import { fill } from "@/shared/utils/auth-rules";
import { SparklesIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { Amount, type NumberFields } from "@/features/admin/components/plan-fields";
import { PERCENT, DOT, PANEL, FIELD, joined } from "./coupon-look";

type Values = ReturnType<typeof readCoupon>["values"];

export function NewCoupon({
  draft,
  list,
  onChange,
  onClose,
  onSave,
}: {
  draft: CouponDraft;
  list: CouponList;
  onChange: (draft: CouponDraft) => void;
  onClose: () => void;
  onSave: (values: Values, summary: ReactNode) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.coupons;
  const id = useId();
  const [tried, setTried] = useState(false);
  const { limits, plans } = list;
  const { values, wrong } = readCoupon(draft, limits);
  const editing: NumberFields = {
    wrong: Object.fromEntries(
      Object.keys(wrong).map((field) => [`coupon.${field}`, "number" as const]),
    ),
  };
  const set = (next: Partial<CouponDraft>) => onChange({ ...draft, ...next });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: list.timeZone }).format(new Date());
  const late = !!draft.startsOn && draft.startsOn < today;
  const badCode = wrong.code && (tried || draft.code.length >= limits.code[0]);
  const namesOf = (options: CouponList["plans"], keys: string[] | null) =>
    joined(
      options.filter(({ key }) => keys?.includes(key)),
      locale,
    );
  const summary = [
    values.code,
    fill(t.off, { percent: formatNumber(locale, values.percent) }),
    `${t.holders}: ${namesOf(list.holders, draft.holders) || t.everyone}`,
    `${t.worksFor}: ${namesOf(plans, draft.plans) || t.allPlans}`,
    values.duration ? plural(locale, values.duration.count, t.units[draft.unit]) : t.forever,
    values.maxFamilies === null ? t.anyFamilies : plural(locale, values.maxFamilies, t.families),
  ].join(DOT);
  const row = (label: string, field: ReactNode, help?: string) => (
    <div className="space-y-2">
      <p className="text-sm font-bold text-ink">{label}</p>
      {field}
      {help && <p className="text-xs leading-5 text-ink-muted">{help}</p>}
    </div>
  );
  const toggle = (label: string, on: boolean, press: () => void) => (
    <button
      key={label}
      type="button"
      aria-pressed={on}
      className={`min-h-9 rounded-full border px-4 text-sm font-bold ${FOCUS_RING} ${
        on
          ? "border-primary bg-primary text-on-primary"
          : "border-control bg-surface text-ink-muted hover:text-ink"
      }`}
      onClick={press}
    >
      {label}
    </button>
  );

  /** Pills to pick from: all of them, or one and more. */
  const choice = (
    field: "holders" | "plans",
    title: string,
    all: string,
    options: CouponList["plans"],
    help: string,
    needed: string,
  ) => {
    const now = draft[field];
    const missing = tried && wrong[field];
    return (
      <fieldset
        aria-describedby={`${id}-${field}`}
        className="space-y-3 rounded-2xl border border-line bg-background p-4"
      >
        <legend className="sr-only">{title}</legend>
        <p aria-hidden="true" className="font-extrabold text-ink">
          {title}
        </p>
        <div className="flex flex-wrap gap-2">
          {toggle(all, now?.length === 0, () => set({ [field]: now?.length === 0 ? null : [] }))}
          {options.map(({ key, name }) =>
            toggle(name[locale], !!now?.includes(key), () => {
              const next = now?.includes(key)
                ? now.filter((item) => item !== key)
                : [...(now ?? []), key];
              // Without the last one nothing is chosen: that is not all of them
              set({ [field]: next.length ? next : null });
            }),
          )}
        </div>
        <p
          id={`${id}-${field}`}
          role={missing ? "alert" : undefined}
          className={`text-xs leading-5 ${missing ? "font-bold text-danger" : "text-ink-muted"}`}
        >
          {missing ? needed : help}
        </p>
      </fieldset>
    );
  };

  return (
    <form
      noValidate
      aria-labelledby={`${id}-title`}
      className={`${PANEL} space-y-6`}
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!Object.keys(wrong).length && !late)
          onSave(values, <span className="font-medium">{summary}</span>);
      }}
    >
      <h2 id={`${id}-title`} className="text-xl font-extrabold">
        {t.new}
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {choice(
          "holders",
          t.pickHolders,
          t.everyone,
          list.holders,
          t.pickHoldersHelp,
          t.holdersNeeded,
        )}
        {choice("plans", t.pickPlans, t.allPlans, plans, t.pickPlansHelp, t.plansNeeded)}
      </div>
      {draft.holders && draft.plans && !wrong.percent && (
        <p role="status" className="font-bold text-ink">
          {fill(draft.holders.length ? t.how : t.howAll, {
            holders: namesOf(list.holders, draft.holders),
            plans: namesOf(plans, draft.plans) || t.anyPlan,
            percent: formatNumber(locale, values.percent),
          })}
        </p>
      )}
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
        {row(
          t.code,
          <>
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
            {badCode && (
              <p id={`${id}-code`} className="text-xs font-bold text-danger">
                {fill(t.codeHelp, {
                  min: formatNumber(locale, limits.code[0]),
                  max: formatNumber(locale, limits.code[1]),
                })}
              </p>
            )}
          </>,
        )}
        {row(
          t.percent,
          <Amount
            field="coupon.percent"
            label={t.percent}
            value={draft.percent}
            range={limits.percent}
            step={5}
            unit={PERCENT}
            editing={editing}
            onChange={(percent) => set({ percent: percent ?? "" })}
          />,
          draft.percent === "100" ? t.freeHelp : t.percentHelp,
        )}
        {row(
          t.duration,
          <div className="flex flex-wrap items-start gap-2">
            {draft.count !== null && (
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
            )}
            {toggle(t.noEndButton, draft.count === null, () =>
              set({ count: draft.count === null ? "1" : null }),
            )}
          </div>,
        )}
        {row(
          t.maxFamilies,
          <Amount
            field="coupon.families"
            label={t.maxFamilies}
            value={draft.families}
            range={limits.families}
            step={10}
            first={100}
            editing={editing}
            onChange={(families) => set({ families })}
          />,
          t.onceHelp,
        )}
        {row(
          t.starts,
          <>
            <input
              type="date"
              aria-label={t.starts}
              aria-invalid={late ? true : undefined}
              min={today}
              value={draft.startsOn}
              className={FIELD}
              onChange={(event) => set({ startsOn: event.target.value })}
            />
            {late && <p className="text-xs font-bold text-danger">{t.late}</p>}
          </>,
          t.startsHelp,
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-5">
        <Button type="button" variant="ghost" onClick={onClose}>
          {dict.admin.customers.cancel}
        </Button>
        <Button type="submit">{t.create}</Button>
      </div>
    </form>
  );
}
