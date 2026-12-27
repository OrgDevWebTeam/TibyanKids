import { type Locale } from "@/shared/i18n/config";
import { formatDate } from "@/shared/i18n/format";
import { type CalendarDay, dayAsDate, sameDay, toMinute, zonedNow } from "./weekly-time";

// Days and hours as the Sessions design writes them ("Thu 3 Dec", "5:00–5:30 PM"), in the page
// language. Days and minutes are already in their time zone (weekly-time.ts), so they are
// formatted as they are, in UTC, never moved into the browser's time zone.

const UTC = { timeZone: "UTC" } as const;

/** Fills `{name}` slots in dictionary text, e.g. "For {child}". */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (slot, key: string) => values[key] ?? slot);
}

/** Isolates a name from the text around it, so it keeps its own direction. */
export const isolate = (name: string) => `⁨${name}⁩`;

/** "Layla and Yusuf": the names together, each keeping its own direction. */
export const nameList = (locale: Locale, names: string[]) =>
  new Intl.ListFormat(locale, { type: "conjunction" }).format(names.map(isolate));

/**
 * A teacher's two initials, as the design's avatars show them. A zero-width non-joiner keeps two
 * Arabic initials from joining into a word.
 */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toUpperCase() ?? "")
    .join("‌");
}

/** Minutes after midnight as a Date, to format as a time of day. */
const timeAsDate = (minute: number) =>
  new Date(Date.UTC(2000, 0, 1, Math.floor(minute / 60), minute % 60));

const TIME: Intl.DateTimeFormatOptions = { ...UTC, hour: "numeric", minute: "2-digit" };

function timeFormat(locale: Locale): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : locale, TIME);
}

/** "5:00 PM" */
export function formatTime(locale: Locale, minute: number): string {
  return timeFormat(locale).format(timeAsDate(minute));
}

/** "5:00–5:30 PM": a lesson from its start to its end ("HH:MM"). */
export function formatTimeRange(locale: Locale, start: string, end: string): string {
  return (
    timeFormat(locale)
      // Midnight is 0, not 1440: a range over two dates would write the dates too.
      .formatRange(timeAsDate(toMinute(start)), timeAsDate(toMinute(end) % (24 * 60)))
      .replace(/\s*–\s*/, "–")
  );
}

/** The parts of a day's date tile: "FRI", "4", "Dec" ("جمعة", "4", "ديسمبر" in Arabic). */
export function dateTile(locale: Locale, day: CalendarDay) {
  const date = dayAsDate(day);
  const weekday = formatDate(locale, date, { ...UTC, weekday: "short" });
  return {
    weekday: locale === "ar" ? weekday.replace(/^ال/, "") : weekday,
    day: formatDate(locale, date, { ...UTC, day: "numeric" }),
    month: formatDate(locale, date, { ...UTC, month: "short" }),
  };
}

/** "Thu 3 Dec" in English, "الخميس 3 ديسمبر" in Arabic. */
export function shortDay(locale: Locale, day: CalendarDay): string {
  const date = dayAsDate(day);
  const { day: number, month } = dateTile(locale, day);
  return `${formatDate(locale, date, { ...UTC, weekday: "short" })} ${number} ${month}`;
}

/**
 * The chosen date in the calendar: "Thu 10 Dec" in English and "10 ديسمبر" in Arabic, as the
 * design's two languages write it.
 */
export function pickedDay(locale: Locale, day: CalendarDay): string {
  if (locale !== "ar") return shortDay(locale, day);
  const { day: number, month } = dateTile(locale, day);
  return `${number} ${month}`;
}

/** "Thursday" */
export function weekdayName(locale: Locale, day: CalendarDay): string {
  return formatDate(locale, dayAsDate(day), { ...UTC, weekday: "long" });
}

/** "December 2026" */
export function monthTitle(locale: Locale, day: CalendarDay): string {
  return formatDate(locale, dayAsDate(day), { ...UTC, month: "long", year: "numeric" });
}

/** The time zone's offset from GMT, such as "GMT+3". */
export function zoneOffset(timeZone: string, now: Date): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(now)
    .find((item) => item.type === "timeZoneName");
  return part?.value ?? timeZone;
}

// The browser has no names for a time zone's city, so the family's (one for the whole platform
// while it serves one country) is named here; any other shows its IANA city.
const CITIES: Record<string, Record<Locale, string>> = {
  "Asia/Amman": { en: "Amman", ar: "عمّان" },
};

/** "Amman, GMT+3", for "Times are in your time zone (…)". */
export function zoneLabel(locale: Locale, timeZone: string, now: Date): string {
  const city =
    CITIES[timeZone]?.[locale] ?? timeZone.split("/").at(-1)?.replaceAll("_", " ") ?? timeZone;
  return `${city}${locale === "ar" ? "، " : ", "}${zoneOffset(timeZone, now)}`;
}

/** "5:00 – 5:30 PM": the teacher's pages write a lesson's hours with spaces around the dash. */
export function lessonHours(locale: Locale, start: string, end: string): string {
  return formatTimeRange(locale, start, end).replace("–", " – ");
}

/** "Thursday 3 December 2026" ("الخميس 3 ديسمبر 2026"), the teacher's next session. */
export function longDay(locale: Locale, day: CalendarDay): string {
  const date = dayAsDate(day);
  const part = (options: Intl.DateTimeFormatOptions) =>
    formatDate(locale, date, { ...UTC, ...options });
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })} ${part({ month: "long" })} ${part({ year: "numeric" })}`;
}

/** "Thursday, 3 December" ("الخميس 3 ديسمبر"), the teacher dashboard's day. */
export function dayAndMonth(locale: Locale, day: CalendarDay): string {
  const date = dayAsDate(day);
  const part = (options: Intl.DateTimeFormatOptions) =>
    formatDate(locale, date, { ...UTC, ...options });
  const weekday = part({ weekday: "long" });
  return `${weekday}${locale === "ar" ? "" : ","} ${part({ day: "numeric" })} ${part({ month: "long" })}`;
}

/** "Amman (GMT+3)", as the teacher's pages write a time zone: `template` places the two parts. */
export function zoneName(locale: Locale, template: string, timeZone: string, now: Date): string {
  const city =
    CITIES[timeZone]?.[locale] ?? timeZone.split("/").at(-1)?.replaceAll("_", " ") ?? timeZone;
  // Isolated: a Latin name such as "UTC (GMT+0)" must not move its brackets in an Arabic line.
  return isolate(fill(template, { city, offset: zoneOffset(timeZone, now) }));
}

/**
 * When something happened, in the time zone: whether it was today, its day ("Wed 2 Dec") and its
 * time ("6:05 PM"), for lines such as "Sent today, 4:12 PM".
 */
export function happenedAt(
  locale: Locale,
  iso: string,
  timeZone: string,
  now: Date,
): { today: boolean; day: string; time: string } {
  const at = zonedNow(new Date(iso), timeZone);
  return {
    today: sameDay(at.today, zonedNow(now, timeZone).today),
    day: shortDay(locale, at.today),
    time: formatTime(locale, at.minute),
  };
}
