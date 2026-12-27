import { PLATFORM_TIME_ZONE, deviceTimeZone, oncePerZone } from "@/shared/utils/time-zone";
import { getSettings, saveTimeZone } from "@/features/teacher/api/teacher-settings-api";

// The teacher's time zone follows their device: it is saved when they open the dashboard, and their
// hours and lessons are then read at their own hour. Moving never changes when a lesson starts.

let saved: string | undefined;
let moves = 0;

const sync = oncePerZone(async (token, zone) => {
  const settings = await getSettings(token);
  if (!settings.ok) return false;
  saved = settings.data.timeZone;
  if (saved === zone) return true;
  const result = await saveTimeZone(token, zone);
  if (!result.ok) return false;
  saved = result.data.timeZone;
  moves += 1;
  return true;
});

/**
 * Saves the device's time zone when it is not the teacher's yet. Gives back how many times it
 * changed while the page is open: after a change, what was read before is in the old zone.
 */
export async function syncTeacherZone(token: string): Promise<number> {
  await sync(token);
  return moves;
}

/** The time zone the teacher reads times in. */
export const teacherZone = (): string => saved ?? deviceTimeZone() ?? PLATFORM_TIME_ZONE;
