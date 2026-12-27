import { type GrowthDomainName, type GrowthWeek } from "@/features/parent/api/growth-api";

// The "Growth history" chart and each card's bars (FE-10, Figma "Parent Dashboard", section 3): the
// minutes a day the child was on each planet, from the day they were added to today, oldest first.
// Pure, so it is easy to test.

/** One domain's minutes a day in each point, oldest first. */
export function minutesOf(history: GrowthWeek[], domain: GrowthDomainName): number[] {
  return history.map((week) => week.domains.find((item) => item.domain === domain)?.minutes ?? 0);
}

/** The chart's highest value: a fifth above the most minutes, so no line touches the top. */
export const chartTop = (minutes: number[]): number => Math.max(1, ...minutes) * 1.25;

/** The most names under the chart and bars on a card, as on the design. */
export const MAX_MARKS = 8;

/** Which of `count` points get a name or a bar: all of them, or 8 spread from first to last. */
export function markedPoints(count: number, most: number = MAX_MARKS): number[] {
  if (count <= most) return Array.from({ length: count }, (_, index) => index);
  return Array.from({ length: most }, (_, mark) => Math.round((mark * (count - 1)) / (most - 1)));
}
