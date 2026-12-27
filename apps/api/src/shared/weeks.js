import config from "./settings/env.js";
import { settings } from "./settings/platformSettings.js";
import { addDays, dayOf, startOfDay } from "./days.js";

export function weekOf(date, weekStartsOn = config.weekStartsOn) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();

  const offset = (weekday - weekStartsOn + 7) % 7;
  const from = addDays(date, -offset);

  return {
    from,
    to: addDays(from, 6),
  };
}

export function weekRange(from, timeZone = settings.timeZone) {
  return {
    from: startOfDay(from, timeZone),
    to: startOfDay(addDays(from, 7), timeZone),
  };
}

export function previousWeek(now = new Date(), timeZone = settings.timeZone) {
  const today = dayOf(now, timeZone);
  const current = weekOf(today);

  return weekOf(addDays(current.from, -7));
}
