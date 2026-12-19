import { AlertBanner } from "@tibyan/ui";
import { type Missing } from "@/features/content-admin/add-content";
import { type PlanetMissing } from "@/features/content-admin/add-planet";
import { type StoryMissing } from "@/features/content-admin/add-story";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";

/** What a content form can show as missing. */
export type Shown = Missing | PlanetMissing | StoryMissing | "category";

type Named = keyof ReturnType<typeof useI18n>["dict"]["contentAdmin"]["add"]["missing"];

/** Ola's "Fix 3 things" banner and its list: "Arabic title, planet, and day and date." */
export function FixBanner({ shown }: { shown: readonly Shown[] }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  if (shown.length === 0) return null;
  const names = shown.flatMap((key) => (key in t.missing ? [t.missing[key as Named]] : []));
  const listed =
    names.length > 1
      ? locale === "ar"
        ? `${names[0]}، ${names
            .slice(1)
            .map((name) => `${t.and}${name}`)
            .join("، ")}.`
        : `${names.slice(0, -1).join(", ")}, ${t.and} ${names.at(-1)}.`
      : `${names[0] ?? ""}.`;
  const capital = locale === "en" ? listed.charAt(0).toUpperCase() + listed.slice(1) : listed;
  return (
    <AlertBanner tone="danger" title={plural(locale, shown.length, t.fixTitle)}>
      {capital}
    </AlertBanner>
  );
}
