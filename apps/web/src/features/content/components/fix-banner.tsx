import { AlertBanner } from "@tibyan/ui";
import { type Missing } from "@/features/content/utils/add-content";
import { type PlanetMissing } from "@/features/content/utils/add-planet";
import { type StoryMissing } from "@/features/content/utils/add-story";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

/** What a content form can show as missing. */
export type Shown = Missing | PlanetMissing | StoryMissing | "category";

type Named = keyof ReturnType<typeof useI18n>["dict"]["contentAdmin"]["add"]["missing"];

/** What still has to be filled in. */
export function FixBanner({
  shown,
  one = false,
  family = false,
}: {
  shown: readonly Shown[];
  one?: boolean;
  family?: boolean;
}) {
  // With one language showing, the names do not say which language
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  if (shown.length === 0) return null;
  const { taskText, arabicTask } = t.familyTask;
  const names: Record<Named, string> = {
    ...t.missing,
    ...(family ? { taskText, arabicTask } : {}),
    ...(one ? t.missingOne : {}),
    ...(family && one ? { taskText, arabicTask: taskText } : {}),
  };
  const listing = shown.flatMap((key) => (key in names ? [names[key as Named]] : []));
  const listed =
    listing.length > 1
      ? locale === "ar"
        ? `${listing[0]}، ${listing
            .slice(1)
            .map((name) => `${t.and}${name}`)
            .join("، ")}.`
        : `${listing.slice(0, -1).join(", ")}, ${t.and} ${listing.at(-1)}.`
      : `${listing[0] ?? ""}.`;
  const capital = locale === "en" ? listed.charAt(0).toUpperCase() + listed.slice(1) : listed;
  return (
    <AlertBanner tone="danger" title={plural(locale, shown.length, t.fixTitle)}>
      {capital}
    </AlertBanner>
  );
}
