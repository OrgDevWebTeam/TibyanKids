// The time zone a family reads its lesson times in. Plans, summaries and streaks follow the platform's.
import { settings } from "./settings/platformSettings.js";

/** The family's time zone, or the platform's. */
export const familyZone = (family) => family?.timeZone ?? settings.timeZone;
