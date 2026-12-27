import { AlertBanner } from "@tibyan/ui";
import { type ReactNode, createContext, useContext } from "react";
import { GlobeIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";

/**
 * Whether a form shows only the app's language (features/content/utils/one-language.ts). A form
 * with no provider shows both.
 */
export const OneLanguage = createContext(false);

/** The languages a form shows: the app's own, or both with English on the left in Arabic too. */
export function useSides(): { sides: readonly ("en" | "ar")[]; one: boolean } {
  const { locale } = useI18n();
  const one = useContext(OneLanguage);
  return { one, sides: one ? [locale] : locale === "ar" ? ["ar", "en"] : ["en", "ar"] };
}

/**
 * The same fields in each language that shows: alone across the card, or in two frames.
 * `error` says where to put a problem that the form names once: on the side that must be written.
 */
export function Sides({
  children,
}: {
  children: (lang: "en" | "ar", side: { error: boolean }) => ReactNode;
}) {
  const { dict } = useI18n();
  const { sides, one } = useSides();
  if (one) {
    const [lang = "en"] = sides;
    return <div className="flex min-w-0 flex-col gap-4">{children(lang, { error: true })}</div>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sides.map((lang) => (
        <LanguageFrame key={lang} lang={lang} labels={dict.contentAdmin.add.panels[lang]}>
          {children(lang, { error: lang === "en" })}
        </LanguageFrame>
      ))}
    </div>
  );
}

/** Under a form's head: the other language is written for the author, or why both must be. */
export function LanguageNote({ why }: { why: "off" | "half" | null }) {
  const t = useI18n().dict.contentAdmin.add.language;
  if (why) return <AlertBanner tone={why === "off" ? "warning" : "info"}>{t[why]}</AlertBanner>;
  return (
    <p className="flex items-start gap-2 text-sm leading-6 font-medium text-ink-muted">
      <GlobeIcon className="mt-0.5 size-5 shrink-0 text-primary" />
      {t.note}
    </p>
  );
}

/**
 * One language of a form (Aa English · ع العربية). Its labels are always in its own language,
 * whatever the app's language, as in the design; the Arabic one is written right to left.
 */
function LanguageFrame({
  lang,
  labels,
  children,
}: {
  lang: "en" | "ar";
  labels: { name: string; badge: string; required: string };
  children: ReactNode;
}) {
  return (
    <fieldset
      lang={lang}
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-4"
    >
      <legend className="sr-only">{labels.name}</legend>
      <div aria-hidden="true" className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-secondary leading-6 font-bold text-on-secondary">
          {labels.badge}
        </span>
        <span className="flex-1 leading-6 font-bold text-ink">{labels.name}</span>
        <span className="text-[13px] leading-5 font-medium text-ink-muted">{labels.required}</span>
      </div>
      {children}
    </fieldset>
  );
}
