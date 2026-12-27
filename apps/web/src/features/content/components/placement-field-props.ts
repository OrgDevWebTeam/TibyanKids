import type { PlacementForm } from "@/features/content/utils/placement-form";
import type { LetterOption, ReferenceAyah } from "@/features/content/api/placement-items-api";
import { FOCUS_RING } from "@/shared/components/frame-look";

// The fields of the placement item editor, for each kind of item (features/content/utils/placement-form.ts).
// Read-only, the same fields show a version that cannot change, and the reviewer's view of it.

/** The fields this editor shows an error on: any other error is listed over the form. */
export const shownField = (key: string) =>
  /^(code|ageBands|prompt\.(ar|en)|ar|en|step|difficulty|text|letterAudio(\.code)?|expected|ayah|choices(\.\d+\.(ar|en))?|answer|surah|ayat|qalqala|phase)$/.test(
    key,
  );

export const SELECT = `min-h-14 w-full rounded-control border-2 bg-surface px-4 text-ink disabled:bg-surface-muted ${FOCUS_RING}`;

export type Props = {
  form: PlacementForm;
  change: (patch: Partial<PlacementForm>) => void;
  /** What is wrong, by the body's path ("choices.1.ar"). */
  errors: Record<string, string>;
  readOnly: boolean;
  /** A new item: its code can be written. */
  isNew: boolean;
  letters: { recordings: boolean; letters: LetterOption[] } | null;
  ayat: ReferenceAyah[] | null;
};
