import { type ApiResult, apiRequest } from "@/shared/api/client";

// The Growth Map of one child (API-004, FE-10): GET /api/v1/children/:id/growth. All five domains
// always come, in the API's order. A domain with no evidence is "not_assessed": its level and
// confidence are null, which is not the same as a low level (FR-GRW-001). Only what the screen uses.

export type GrowthDomainName = "faith" | "quran" | "arabic" | "character" | "future_skills";

export type Confidence = "low" | "medium" | "high";

/** A competency's name comes in both interface languages. */
export type NextGoal = { id: string; code: string; name: { ar: string; en: string } };

/** What each card counts, in the design's order ("12 reading sessions · 3 new letters"). */
export const CARD_COUNTS = {
  character: ["observations", "storyDecisions"],
  arabic: ["readingSessions", "newLetters"],
  future_skills: ["challenges", "projects"],
  faith: ["routines", "quranSessions"],
} as const;
export type CountName = (typeof CARD_COUNTS)[keyof typeof CARD_COUNTS][number];
export type DomainCount = { name: CountName; count: number };

export type GrowthDomain = {
  domain: GrowthDomainName;
  status: "assessed" | "not_assessed";
  /** 0 to 5, or null when not assessed. */
  level: number | null;
  confidence: Confidence | null;
  evidenceCount: number;
  totalCompetencies: number;
  assessedCompetencies: number;
  nextGoal: NextGoal | null;
  /**
   * The design's line about the domain ("Honesty and generosity show up in daily choices."). Null
   * when the domain is not assessed.
   */
  summary: Words | null;
  /** The design's counts line; empty for Quran, which has its own page. */
  counts: DomainCount[];
};

export type GrowthEvidence = {
  domain: GrowthDomainName;
  sourceType: string;
  /** When it happened, as an ISO date. */
  occurredAt: string;
};

/** One domain in a point: the minutes a day the child was on its planet. */
export type GrowthWeekDomain = { domain: GrowthDomainName; minutes: number };

/**
 * One point of the growth history (BE-18, #174): the time on the planets in that day,
 * week or month. `from` and `to` are calendar days ("2026-12-07"), in the family's time zone.
 */
export type GrowthWeek = { from: string; to: string; domains: GrowthWeekDomain[] };

/**
 * What the history is asked for (#174), from the day the child was added to today: "week" is a
 * point a week, "month" a point a month and "year" the same for the last 12 months.
 */
export type GrowthPeriod = "week" | "month" | "year";

export const GROWTH_PERIODS: readonly GrowthPeriod[] = ["week", "month", "year"];

/** What one point covers: finer than the period while the child has little history. */
export type GrowthStep = "day" | "week" | "month";
const GROWTH_STEPS: readonly GrowthStep[] = ["day", "week", "month"];

/** A text in both languages. */
type Words = { ar: string; en: string };

/** Where a value is heading this week. */
export type StoryTrend = "rising" | "steady" | "falling";

/**
 * This week's story decisions (the dashboard's "From the growth map"): one line about them, and the
 * value they show with its domain and trend ("Manners · Generosity rising"). Null
 * without a story this week.
 */
export type StoryDecisions = {
  line: Words;
  domain: GrowthDomainName;
  /** Null when the stories show more than one skill (the API names one only). */
  value: Words | null;
  trend: StoryTrend;
};

export type GrowthMap = {
  domains: GrowthDomain[];
  recentEvidence: GrowthEvidence[];
  /** The chosen period's points, oldest first. Empty while the API has no history. */
  history: GrowthWeek[];
  /** The period the history covers: an older API without periods gives weeks. */
  period: GrowthPeriod;
  step: GrowthStep;
  /** The day the child was added ("2026-12-20"); null from an older API. */
  createdOn: string | null;
  /** One line about the history in both languages, from the API; null when it sends none. */
  narrative: Words | null;
  /** This week's story decisions; null when the API sends none. */
  stories: StoryDecisions | null;
};

type ApiWords = { ar?: unknown; en?: unknown } | null;

type ApiGrowth = {
  domains: (Omit<GrowthDomain, "summary" | "counts"> & {
    competencies?: unknown;
    summary?: ApiWords;
    counts?: Record<string, unknown> | null;
  })[];
  recentEvidence: (GrowthEvidence & { result?: unknown; competencyId?: string })[];
  history?: {
    from: string;
    to: string;
    domains: { domain: GrowthDomainName; minutes?: unknown }[];
  }[];
  period?: string;
  step?: string;
  createdOn?: unknown;
  narrative?: ApiWords;
  stories?: { line?: ApiWords; domain?: unknown; value?: ApiWords | null; trend?: unknown } | null;
};

/** Whether it is one of the periods. */
const isPeriod = (value: unknown): value is GrowthPeriod =>
  GROWTH_PERIODS.includes(value as GrowthPeriod);

const DOMAIN_NAMES: readonly GrowthDomainName[] = [
  "faith",
  "quran",
  "arabic",
  "character",
  "future_skills",
];
const TRENDS: readonly StoryTrend[] = ["rising", "steady", "falling"];

/** A text from the API, when it has it in both languages. */
function toWords(value: ApiWords | undefined): Words | null {
  const ar = typeof value?.ar === "string" ? value.ar.trim() : "";
  const en = typeof value?.en === "string" ? value.en.trim() : "";
  return ar && en ? { ar, en } : null;
}

/** A card's counts, when the API sends whole numbers for them. */
export function toCounts(
  domain: GrowthDomainName,
  value: Record<string, unknown> | null | undefined,
): DomainCount[] {
  if (domain === "quran") return [];
  return CARD_COUNTS[domain].flatMap((name) => {
    const count = value?.[name];
    return typeof count === "number" && Number.isInteger(count) && count >= 0
      ? [{ name, count }]
      : [];
  });
}

/** The week's story decisions, when the API sends their line, domain and trend. */
export function toStories(value: ApiGrowth["stories"]): StoryDecisions | null {
  const line = toWords(value?.line);
  const storyValue = toWords(value?.value);
  const domain = DOMAIN_NAMES.find((name) => name === value?.domain);
  const trend = TRENDS.find((name) => name === value?.trend);
  return line && domain && trend ? { line, domain, value: storyValue, trend } : null;
}

/** The child's Growth Map with the history of one period (GET /api/v1/children/:id/growth). */
export async function getGrowth(
  token: string,
  childId: string,
  period: GrowthPeriod = "week",
  /** Days picked in From and To; without them, from the day the child was added to today. */
  range?: { from: string; to: string },
): Promise<ApiResult<GrowthMap>> {
  const span = range ? `&from=${range.from}&to=${range.to}` : "";
  const result = await apiRequest<ApiGrowth>(
    `/api/v1/children/${encodeURIComponent(childId)}/growth?period=${period}${span}`,
    { token },
  );
  if (!result.ok) return result;
  const shown = isPeriod(result.data.period) ? result.data.period : "week";
  return {
    ok: true,
    data: {
      domains: result.data.domains.map(
        ({
          domain,
          status,
          level,
          confidence,
          evidenceCount,
          totalCompetencies,
          assessedCompetencies,
          nextGoal,
          summary,
          counts,
        }) => ({
          domain,
          status,
          level,
          confidence,
          evidenceCount,
          totalCompetencies,
          assessedCompetencies,
          nextGoal,
          summary: toWords(summary),
          counts: toCounts(domain, counts),
        }),
      ),
      recentEvidence: result.data.recentEvidence.map(({ domain, sourceType, occurredAt }) => ({
        domain,
        sourceType,
        occurredAt,
      })),
      history: (result.data.history ?? []).map(({ from, to, domains }) => ({
        from,
        to,
        domains: domains.map(({ domain, minutes }) => ({
          domain,
          minutes: typeof minutes === "number" && minutes > 0 ? minutes : 0,
        })),
      })),
      period: shown,
      step:
        GROWTH_STEPS.find((step) => step === result.data.step) ??
        (shown === "week" ? "week" : "month"),
      createdOn: typeof result.data.createdOn === "string" ? result.data.createdOn : null,
      narrative: toWords(result.data.narrative),
      stories: toStories(result.data.stories),
    },
  };
}
