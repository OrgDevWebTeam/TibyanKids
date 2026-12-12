import { type GrowthDomainName, type GrowthWeek } from "./growth-api";

// The "Growth history" chart and each card's weekly bars (FE-10, Figma "Parent Dashboard",
// section 3), from the history the Growth Map now returns (BE-18): the last 8 completed weeks,
// oldest first. A week where a domain had no evidence yet has no level: the chart leaves a gap
// and the bar stays a stub, never a low level (FR-GRW-001). Pure, so it is easy to test.

/** The highest level the API gives. */
export const TOP_LEVEL = 5;

/** One domain's level in each week, oldest first; null when it was not assessed that week. */
export function weeklyLevels(history: GrowthWeek[], domain: GrowthDomainName): (number | null)[] {
  return history.map((week) => {
    const found = week.domains.find((item) => item.domain === domain);
    if (!found || found.status === "not_assessed" || found.level === null) return null;
    return Math.min(TOP_LEVEL, Math.max(0, found.level));
  });
}

/** The runs of weeks that have a level, as week indexes: each run is one piece of the line. */
export function lineRuns(levels: (number | null)[]): number[][] {
  const runs: number[][] = [];
  let run: number[] = [];
  levels.forEach((level, index) => {
    if (level === null) {
      if (run.length > 0) runs.push(run);
      run = [];
    } else {
      run.push(index);
    }
  });
  if (run.length > 0) runs.push(run);
  return runs;
}

/** The latest week with a level, where the line ends with a dot; -1 when there is none. */
export function lastLevelled(levels: (number | null)[]): number {
  for (let index = levels.length - 1; index >= 0; index -= 1) {
    if (levels[index] !== null) return index;
  }
  return -1;
}
