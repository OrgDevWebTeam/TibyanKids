// Where this device is, as the browser knows it ("America/New_York"). It follows the device's
// clock settings, so it needs no permission and no location.

/** The platform's own time zone: used until somebody's is known. */
export const PLATFORM_TIME_ZONE = "Asia/Amman";

/**
 * The device's time zone, or undefined when it names no place: "UTC" is what servers and browsers
 * that hide the zone answer, so it must not be saved as somebody's home.
 */
export function deviceTimeZone(
  zone: string | undefined = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string | undefined {
  return zone && /^[A-Za-z_]+\//.test(zone) && !zone.startsWith("Etc/") ? zone : undefined;
}

/**
 * Runs `save` once for each login and zone while the page is open: again after a trip, or for
 * another person. A failed one is tried again the next time.
 */
export function oncePerZone(save: (token: string, zone: string) => Promise<boolean>) {
  let done: string | undefined;
  return async (token: string): Promise<void> => {
    const zone = deviceTimeZone();
    if (!zone || done === `${token} ${zone}`) return;
    if (await save(token, zone)) done = `${token} ${zone}`;
  };
}
