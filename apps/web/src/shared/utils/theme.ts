import { useSyncExternalStore } from "react";

// Light and dark modes (the designer's landing page and Parent Dashboard both have a theme
// toggle). Dark uses the design system's dark tokens (data-theme="dark"). The first visit follows
// the device's setting (only the landing page starts dark, as its design does), then the visitor's
// choice is remembered on this device. A display preference, not personal data. Every page reads the same
// value, so a mode chosen on one page applies on the next.

export type Theme = "light" | "dark";

const STORAGE_KEY = "tibyan.theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

// The choice made in this visit, for when storage is blocked and cannot remember it.
let chosenTheme: Theme | undefined;
const listeners = new Set<() => void>();

/** The theme the visitor chose. */
function savedTheme(): Theme | undefined {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "dark" || value === "light" ? value : undefined;
  } catch {
    // Storage can be blocked: then the device's setting decides.
    return undefined;
  }
}

/** The theme of the device. */
function deviceTheme(): Theme {
  return typeof matchMedia === "function" && matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

/** The choice made in this visit, or the remembered one, or the device's setting, or light. */
export function readTheme(): Theme {
  return chosenTheme ?? savedTheme() ?? deviceTheme();
}

/** Listens for changes of the theme. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Until the visitor chooses, follow the device when its setting changes.
  const query = typeof matchMedia === "function" ? matchMedia(DARK_QUERY) : undefined;
  query?.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    query?.removeEventListener("change", listener);
  };
}

/** Changes the theme and keeps it. */
function setTheme(next: Theme): void {
  chosenTheme = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Without storage the mode still changes; it is only not remembered.
  }
  for (const listener of listeners) listener();
}

/** The current mode and a way to choose one, shared by every page. */
export function useTheme(): [Theme, (theme: Theme) => void] {
  return [useSyncExternalStore(subscribe, readTheme), setTheme];
}

/** What the parent chose on their profile: a mode, or "system" to follow the device. */
export type ThemeChoice = Theme | "system";

/** The mode chosen in this visit or remembered, or "system" when the device decides. */
export function readThemeChoice(): ThemeChoice {
  return chosenTheme ?? savedTheme() ?? "system";
}

/** Chooses a mode, or forgets the choice so the device's setting decides again. */
export function setThemeChoice(choice: ThemeChoice): void {
  if (choice !== "system") return setTheme(choice);
  chosenTheme = undefined;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is blocked: nothing was remembered.
  }
  for (const listener of listeners) listener();
}

/** The parent's choice and a way to change it (Parent profile's Theme). */
export function useThemeChoice(): [ThemeChoice, (choice: ThemeChoice) => void] {
  return [useSyncExternalStore(subscribe, readThemeChoice), setThemeChoice];
}
