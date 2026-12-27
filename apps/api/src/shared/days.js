// Calendar days in a time zone, so "today" for a family means their day, not the server's.
// Only Intl (built into Node) is used: no date library.

const DAY_MS = 24 * 60 * 60 * 1000;

/** The day of an instant in a time zone, as YYYY-MM-DD. */
export function dayOf(instant, timeZone) {
  // en-CA writes dates as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** The day before or after a YYYY-MM-DD day. */
export function addDays(date, days) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

// How far the time zone's clock is ahead of UTC at an instant, in milliseconds
export function offsetAt(instant, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  const clock = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return clock - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant a YYYY-MM-DD day starts in a time zone. */
export function startOfDay(date, timeZone) {
  const [y, m, d] = date.split("-").map(Number);
  const midnightUtc = Date.UTC(y, m - 1, d);
  let start = midnightUtc - offsetAt(new Date(midnightUtc), timeZone);
  // On a day when the clocks change, the offset at midnight can differ from the one at noon UTC
  const corrected = midnightUtc - offsetAt(new Date(start), timeZone);
  if (corrected !== start) start = corrected;
  return new Date(start);
}

/** The instant a clock shows `minute` (after midnight) on a day, also when the clocks change then. */
export function instantAt(date, minute, timeZone) {
  const [y, m, d] = date.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d, 0, minute);
  const near = new Date(wall - offsetAt(new Date(wall), timeZone));
  return new Date(wall - offsetAt(near, timeZone));
}

/** The day and the minute after midnight a clock shows at an instant. */
export function clockAt(instant, timeZone) {
  const wall = new Date(instant.getTime() + offsetAt(instant, timeZone));
  return {
    date: wall.toISOString().slice(0, 10),
    minute: wall.getUTCHours() * 60 + wall.getUTCMinutes(),
  };
}

/** From the start of a day to the start of the next one: [from, to). */
export function dayRange(date, timeZone) {
  return { from: startOfDay(date, timeZone), to: startOfDay(addDays(date, 1), timeZone) };
}

/** True when the name is a time zone Node knows, such as "Asia/Amman". */
export function isTimeZone(name) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
