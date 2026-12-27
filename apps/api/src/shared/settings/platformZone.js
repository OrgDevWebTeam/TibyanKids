// The platform's time zone, for code that must load without the whole config (the task code, which
// the models use). platformSettings.js hands over its settings when the API loads it.
let settings = null;

/** Uses these settings from now on. */
export function usePlatformSettings(current) {
  settings = current;
}

/** The zone an admin chose, or FAMILY_TIME_ZONE as shared/settings/env.js reads it (checked at start-up). */
export const platformZone = () => settings?.timeZone ?? (process.env.FAMILY_TIME_ZONE || "UTC");
