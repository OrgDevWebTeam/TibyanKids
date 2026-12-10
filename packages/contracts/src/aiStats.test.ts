import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AI_DECISIONS, RECITATION_LEVELS } from "./ai";
import {
  AI_STATS_AGE_BANDS,
  AI_STATS_FAILURES,
  AI_STATS_MIN_GROUP_SIZE,
  AI_STATS_NOTE_SOURCES,
  type AiStatsGroup,
  aiStatsQuerySchema,
  aiStatsSchema,
} from "./aiStats";

const examplePath = join(__dirname, "..", "data", "ai_stats_example.json");
const example = JSON.parse(readFileSync(examplePath, "utf8"));

/** Every group of attempts in a stats response, with the total first. */
function groupsOf(kind: {
  total: AiStatsGroup;
  byAgeBand: AiStatsGroup[];
  byModel: AiStatsGroup[];
}) {
  return [kind.total, ...kind.byAgeBand, ...kind.byModel];
}

/** The sum of one count over a breakdown. */
function sumOf(groups: AiStatsGroup[], pick: (group: AiStatsGroup) => number) {
  let sum = 0;
  for (const group of groups) sum += pick(group);
  return sum;
}

describe("AI stats contract", () => {
  it("accepts the example", () => {
    expect(aiStatsSchema.safeParse(example).success).toBe(true);
  });

  it("rejects a field that is not in the contract, such as a child id", () => {
    const withChild = { ...example, ayat: { ...example.ayat, childId: "abc" } };
    expect(aiStatsSchema.safeParse(withChild).success).toBe(false);
  });

  it("uses the contract's decisions, levels, failures and note sources as keys", () => {
    const total = example.ayat.total;
    expect(Object.keys(total.decisions)).toEqual([...AI_DECISIONS]);
    expect(Object.keys(total.fallbacksByFailure)).toEqual([...AI_STATS_FAILURES]);
    expect(Object.keys(example.escalations.openedBySource)).toEqual([...AI_STATS_NOTE_SOURCES]);
    expect(example.ayat.byLevel.map((g: { level: string }) => g.level)).toEqual([
      ...RECITATION_LEVELS,
    ]);
    expect(example.ayat.byAgeBand.map((g: { ageBand: string }) => g.ageBand)).toEqual([
      ...AI_STATS_AGE_BANDS,
    ]);
  });

  it("accepts dates only as YYYY-MM-DD in the query", () => {
    expect(aiStatsQuerySchema.safeParse({ from: "2026-12-01", to: "2026-12-07" }).success).toBe(
      true,
    );
    expect(aiStatsQuerySchema.safeParse({}).success).toBe(true);
    expect(aiStatsQuerySchema.safeParse({ from: "1 Dec 2026" }).success).toBe(false);
  });
});

describe("the example is consistent, so the screen can be built on it", () => {
  it("adds each breakdown up to the total", () => {
    for (const kind of [example.ayat, example.words]) {
      for (const breakdown of [kind.byAgeBand, kind.byModel]) {
        expect(sumOf(breakdown, (g) => g.attempts)).toBe(kind.total.attempts);
        expect(sumOf(breakdown, (g) => g.fallbacks)).toBe(kind.total.fallbacks);
      }
    }
    expect(sumOf(example.ayat.byLevel, (g) => g.attempts)).toBe(example.ayat.total.attempts);
  });

  it("hides rates and times only for groups under the minimum size", () => {
    for (const group of [
      ...groupsOf(example.ayat),
      ...example.ayat.byLevel,
      ...groupsOf(example.words),
    ]) {
      const small = group.attempts < AI_STATS_MIN_GROUP_SIZE;
      expect(group.decisionRates.uncertain === null).toBe(small);
      expect(group.fallbackRate === null).toBe(small);
      expect(group.latencyMs === null).toBe(small);
    }
  });

  it("adds the days up to the totals", () => {
    let ayat = 0;
    let words = 0;
    let opened = 0;
    for (const day of example.days) {
      ayat += day.ayatAttempts;
      words += day.wordAttempts;
      opened += day.escalationsOpened;
    }
    expect(ayat).toBe(example.ayat.total.attempts);
    expect(words).toBe(example.words.total.attempts);
    expect(opened).toBe(example.escalations.opened);
  });
});
