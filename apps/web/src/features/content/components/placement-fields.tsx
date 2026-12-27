import { hasChoices } from "@/features/content/utils/placement-form";
import type { Props } from "./placement-field-props";
import { ItemCard, QuestionCard, ChoicesCard } from "./placement-item-cards";
import { AyahCard, PassageCard } from "./placement-ayah-cards";

// The fields of the placement item editor, for each kind of item (features/content/utils/placement-form.ts).
// Read-only, the same fields show a version that cannot change, and the reviewer's view of it.

/** The fields of a placement item, by its kind. */
export function PlacementFields(props: Props) {
  const { form, readOnly } = props;
  return (
    // A disabled fieldset disables every field inside it
    <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-6">
      <ItemCard {...props} />
      <QuestionCard {...props} />
      {form.kind === "quran_circle" && <AyahCard {...props} />}
      {hasChoices(form.kind) && <ChoicesCard {...props} />}
      {form.kind === "passage" && <PassageCard {...props} />}
    </fieldset>
  );
}
