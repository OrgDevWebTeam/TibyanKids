import type { Problem } from "@/features/admin/utils/plan-draft";
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@tibyan/ui";
import type { PlanValues } from "@/features/admin/utils/plan-types";
import { useI18n } from "@/shared/i18n/locale-data";

type UnsavedPlansProps = {
  problem: string | undefined;
  undo: Dispatch<SetStateAction<boolean>>;
  save: (values: PlanValues) => void;
  read: { values: PlanValues; wrong: Record<string, Problem>; noneSold: boolean };
};

/** How many changes wait, with undo and save. */
export function UnsavedPlans({ problem, undo, save, read }: UnsavedPlansProps) {
  const { dict } = useI18n();
  const t = dict.admin.plans;
  return (
    <section
      aria-label={t.unsaved}
      className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-card border border-primary bg-surface p-4 shadow-[0_12px_32px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_45%,transparent)]"
    >
      {problem ? (
        <p role="alert" className="text-sm font-bold text-danger">
          {problem}
        </p>
      ) : (
        <p className="text-sm font-bold text-ink">{t.unsaved}</p>
      )}
      <div className="ms-auto flex gap-2">
        <Button type="button" variant="ghost" onClick={() => undo(true)}>
          {t.undo}
        </Button>
        <Button type="button" onClick={() => save(read.values)}>
          {t.save}
        </Button>
      </div>
    </section>
  );
}
