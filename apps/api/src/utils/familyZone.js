// The time zone in which a family reads its lesson times: the one the parent chose, else the platform's
// (FAMILY_TIME_ZONE). Days in plans, summaries, reports and streaks still follow the platform's.
import config from "../config/env.js";

export const familyZone = (family) => family?.timeZone ?? config.familyTimeZone;
