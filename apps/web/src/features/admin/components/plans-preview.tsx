import type { PlanText } from "@/features/admin/utils/subscriptions";
import { type IconProps, EyeIcon, PencilIcon } from "@/shared/components/dashboard-icons";
import type { Dispatch, SetStateAction, CSSProperties, ReactNode } from "react";
import { cardLines, lessPercent } from "@/features/admin/utils/plan-settings";
import type { DraftPlan } from "@/features/admin/utils/plan-draft";
import type { PlanOfferValues } from "@/features/admin/utils/plan-types";
import { formatMoney } from "@/shared/utils/money";
import { itemText } from "@/shared/utils/plans";
import type { PlanLineKind } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { Card, columnsFor } from "@/features/parent/components/subscription/plan-card";
import { PlanEditor } from "@/features/admin/components/plan-editor";
import type { Editing, Language } from "@/features/admin/components/plan-fields";

type EditOrPreviewProps = {
  segment: (label: string, on: boolean, choose: () => void, icon?: ReactNode) => ReactNode;
  preview: boolean;
  setPreview: Dispatch<SetStateAction<boolean>>;
  language: Language;
  setLanguage: Dispatch<SetStateAction<Language>>;
};

/** The switch between editing the plans and seeing them as a family does. */
export function EditOrPreview({
  segment,
  preview,
  setPreview,
  language,
  setLanguage,
}: EditOrPreviewProps) {
  const { dict } = useI18n();
  const t = dict.admin.plans;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="group" aria-label={t.view} className="inline-flex rounded-full bg-raised p-1">
        {segment(t.editView, !preview, () => setPreview(false), <PencilIcon className="size-4" />)}
        {segment(t.preview, preview, () => setPreview(true), <EyeIcon className="size-4" />)}
      </div>
      {!preview && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-ink-muted">{t.writeIn}</span>
          <div
            role="group"
            aria-label={t.writeIn}
            className="inline-flex rounded-full bg-raised p-1"
          >
            {(["en", "ar"] as const).map((item) =>
              segment(t.languages[item], language === item, () => setLanguage(item)),
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type PlanCardsProps = {
  plans: {
    plan: DraftPlan;
    free: boolean;
    name: string;
    offer: Omit<PlanOfferValues, "key">;
    look: {
      tag?: string | undefined;
      Icon: ({ className }: IconProps) => ReactNode;
      recommended: boolean;
      marked: boolean;
    };
  }[];
  preview: boolean;
  kinds: Record<string, PlanText>;
  editing: Editing;
  setPlan: (plan: DraftPlan, next: Partial<DraftPlan>) => void;
  remove: ({ id, key }: DraftPlan) => void;
};

/** The plans, to edit or as the parents see them. */
export function PlanCards({ plans, preview, kinds, editing, setPlan, remove }: PlanCardsProps) {
  const { dict, locale } = useI18n();
  const words = dict.subscription;
  return (
    <ul
      aria-label={words.plans.list}
      style={{ "--columns": columnsFor(plans.length) } as CSSProperties}
      className="grid gap-x-4 gap-y-9 pt-3 @2xl:grid-cols-2 @min-[66rem]:grid-cols-[repeat(var(--columns),minmax(0,1fr))]"
    >
      {plans.map(({ plan, free, name, offer, look }) =>
        preview ? (
          <Card
            key={plan.id}
            {...look}
            name={name}
            tagline={offer.tagline[locale]}
            mine={false}
            price={formatMoney(locale, lessPercent(offer.monthlyCents, offer.discount), false)}
            {...(offer.discount > 0
              ? { full: formatMoney(locale, offer.monthlyCents, false), discount: offer.discount }
              : {})}
            per={words.per.monthly}
            note={free ? words.plans.freeNote : words.plans.billedMonthly}
            lines={cardLines(offer, kinds, free).map((item) =>
              itemText(locale, words, { ...item, kind: item.kind as PlanLineKind | null }),
            )}
          />
        ) : (
          <PlanEditor
            key={plan.id}
            plan={plan}
            free={free}
            look={look}
            name={name}
            editing={editing}
            onChange={(next) => setPlan(plan, next)}
            onDelete={free ? undefined : () => remove(plan)}
          />
        ),
      )}
    </ul>
  );
}
