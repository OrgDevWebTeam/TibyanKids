import { useParams } from "react-router";
import { DEFAULT_LOCALE, hasLocale, type Locale } from "./config";
import ar from "@/shared/i18n/shell-dictionaries/ar.json";
import en from "@/shared/i18n/shell-dictionaries/en.json";

/** The few strings that must show even when a language file cannot download, so they are in the main bundle. */
export type ShellText = typeof en;

// ar.json must match the shape of en.json, or this line fails the type check (VAL-009).
const SHELL_TEXT: Record<Locale, ShellText> = { ar, en };

/** Shell text for a known locale. */
export function shellTextFor(locale: Locale): ShellText {
  return SHELL_TEXT[locale];
}

/** Shell text for the `:locale` in the URL. Falls back to the default outside locale routes. */
export function useShellText(): ShellText {
  const { locale } = useParams<{ locale?: string }>();
  return shellTextFor(locale && hasLocale(locale) ? locale : DEFAULT_LOCALE);
}

/** Both languages, for the page shown when the current language itself failed to load. */
export const ALL_SHELL_TEXT = SHELL_TEXT;
