import { AlertBanner } from "@tibyan/ui";
import { useSyncExternalStore } from "react";
import { type Locale } from "@/shared/i18n/config";
import { shellTextFor } from "@/shared/i18n/shell-text";

/** Listens for the connection going and coming back. */
function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** X06 — tells the user when the connection drops. */
export function OfflineBanner({ locale }: { locale: Locale }) {
  // A notice only: nothing is kept for offline use, as devices are often shared
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  const text = shellTextFor(locale);

  if (online) return null;
  return (
    <AlertBanner tone="warning" title={text.offline.title}>
      {text.offline.body}
    </AlertBanner>
  );
}
