import type { ReactNode } from "react";
import type { DraftLimits } from "@/features/admin/utils/plan-draft";
import type { LineRule } from "@/features/admin/utils/plan-types";
import { type Editing, useWords, Amount } from "./plan-fields";

/** The first number after "Unlimited". */
const FIRST = 1;
export const FIRST_MINUTES = 30;

/** One limit: what the card calls it, and its number. */
export function LimitRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <li className="space-y-2 py-3 first:pt-0">
      {label}
      {children}
    </li>
  );
}

export function LimitAmount({
  id,
  field,
  own,
  editing,
  onChange,
}: {
  id: string;
  field: LineRule;
  own: DraftLimits;
  editing: Editing;
  onChange: (own: DraftLimits) => void;
}) {
  const { t } = useWords();
  return (
    <Amount
      field={`${id}.limits.${field}`}
      label={t.limits.fields[field]}
      value={own[field]}
      range={editing.limits[field]}
      first={FIRST}
      editing={editing}
      onChange={(value) => onChange({ ...own, [field]: value })}
    />
  );
}
