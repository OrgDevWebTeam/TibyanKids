// A week's number in the year, shared by Child growth's chart ("W48") and Family Tasks' week
// switcher ("Week 48 · 23–29 Nov"). Pure, so it is easy to test.

/**
 * The week's number in the year (ISO 8601), named on the chart's axis ("W36"). A family's week
 * may start on another day than Monday, so the number is the one of the week's middle day.
 */
export function weekNumber(from: string): number {
  const day = new Date(`${from}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 3);
  // The ISO week is the one of its Thursday.
  const thursday = new Date(day);
  thursday.setUTCDate(day.getUTCDate() + 3 - ((day.getUTCDay() + 6) % 7));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - yearStart) / 86_400_000 / 7) + 1;
}
