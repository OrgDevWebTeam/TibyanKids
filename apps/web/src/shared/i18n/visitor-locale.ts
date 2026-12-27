import { apiUrl } from "@/shared/api/client";
import { DEFAULT_LOCALE, hasLocale, type Locale } from "./config";
import { knownLocale, savedLocale } from "./preferred-locale";

/** The language of an address that names none: chosen, the browser's, or the platform's. */
export async function visitorLocale(): Promise<Locale> {
  // Without an answer in two seconds the built-in one, so the page always opens
  const known = knownLocale(savedLocale(), navigator.languages);
  if (known) return known;
  try {
    const response = await fetch(apiUrl("/api/v1/platform"), {
      signal: AbortSignal.timeout(2000),
    });
    const { defaultLanguage } = (await response.json()) as { defaultLanguage?: unknown };
    if (typeof defaultLanguage === "string" && hasLocale(defaultLanguage)) return defaultLanguage;
  } catch {
    // Offline, or the API is down
  }
  return DEFAULT_LOCALE;
}
