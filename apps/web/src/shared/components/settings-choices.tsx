import { MoonIcon, SettingsIcon, SunIcon } from "@/shared/components/dashboard-icons";
import type { Locale } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ThemeChoice, useThemeChoice } from "@/shared/utils/theme";

const THEME_ICONS: Record<ThemeChoice, typeof SunIcon> = {
  light: SunIcon,
  dark: MoonIcon,
  system: SettingsIcon,
};

/** Website language: a card for each, the page's own first. Applies as soon as it is chosen. */
export function LanguageChoice({
  id,
  languages,
  chosen,
  onChoose,
}: {
  id: string;
  languages: Locale[];
  chosen: Locale;
  onChoose: (locale: Locale) => void;
}) {
  const { dict } = useI18n();
  const p = dict.parentProfile;
  return (
    <fieldset>
      <legend className="mb-3 leading-6 font-bold text-ink">{p.language}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {languages.map((code) => (
          <label
            key={code}
            className="group flex min-h-[78px] cursor-pointer items-center gap-3 rounded-2xl border border-[var(--tibyan-border)] bg-surface p-4 has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:checked]:ring-1 has-[:checked]:ring-primary has-[:checked]:ring-inset has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
          >
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised text-lg font-bold text-primary group-has-[:checked]:bg-surface"
            >
              {code === "en" ? "Aa" : "ع"}
            </span>
            <span lang={code} className="min-w-0 flex-1 leading-6 font-bold text-ink">
              {p.languages[code]}
            </span>
            <input
              type="radio"
              name={`${id}-language`}
              value={code}
              checked={chosen === code}
              onChange={() => onChoose(code)}
              className="size-5.5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-control bg-surface checked:border-[6px] checked:border-primary focus-visible:outline-none"
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Theme: Light, Dark or System, applied as soon as it is chosen (kept in the browser). */
export function ThemeChoiceField({
  id,
  labels,
  quiet = false,
}: {
  id: string;
  /** The modes' names where a design words them differently (the content admin's "النظام"). */
  labels?: Record<ThemeChoice, string>;
  /** The content admin's look: the other modes' icons grey, on the muted surface. */
  quiet?: boolean;
}) {
  const { dict } = useI18n();
  const p = dict.parentProfile;
  const names = labels ?? p.themes;
  const [theme, setThemeChoice] = useThemeChoice();
  return (
    <fieldset>
      <legend className="mb-6 leading-6 font-bold text-ink">{p.theme}</legend>
      {/* The segmented control: a pill on bg/raised, the chosen mode on the surface. On a
          phone it takes the whole width, the three modes sharing it. */}
      <div
        className={`flex items-center gap-1 rounded-full p-1.5 sm:inline-flex sm:p-3 ${quiet ? "bg-surface-muted" : "bg-raised"}`}
      >
        {(["light", "dark", "system"] as const).map((choice) => {
          const Icon = THEME_ICONS[choice];
          return (
            <label
              key={choice}
              className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-3 leading-6 font-bold text-ink-muted has-[:checked]:h-14 has-[:checked]:bg-surface has-[:checked]:text-link has-[:checked]:shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus sm:flex-none sm:px-4 sm:has-[:checked]:gap-4"
            >
              <input
                type="radio"
                name={`${id}-theme`}
                value={choice}
                checked={theme === choice}
                onChange={() => setThemeChoice(choice)}
                className="sr-only"
              />
              <Icon className={`size-4 ${quiet ? "" : "text-primary"}`} />
              {names[choice]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
