import { type ApiResult, apiRequest } from "@/lib/api/client";

// The Growth Map of one child (API-004, FE-10): GET /api/v1/children/:id/growth. All five domains
// always come, in the API's order. A domain with no evidence is "not_assessed": its level and
// confidence are null, which is not the same as a low level (FR-GRW-001). Only what the screen uses.

export type GrowthDomainName = "faith" | "quran" | "arabic" | "character" | "future_skills";

export type Confidence = "low" | "medium" | "high";

/** A competency's name comes in both interface languages. */
export type NextGoal = { id: string; code: string; name: { ar: string; en: string } };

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
};

export type GrowthEvidence = {
  domain: GrowthDomainName;
  sourceType: string;
  /** When it happened, as an ISO date. */
  occurredAt: string;
};

/** One domain at the end of a past week: the same rules as today's map, without the goal. */
export type GrowthWeekDomain = Pick<GrowthDomain, "domain" | "status" | "level" | "evidenceCount">;

/**
 * One point of the growth history (BE-18, #174): what the evidence up to the end of that completed
 * week or month said. `from` and `to` are calendar days ("2026-12-07"), in the family's time zone.
 */
export type GrowthWeek = { from: string; to: string; domains: GrowthWeekDomain[] };

/**
 * How far back the history goes (#174): "week" is the last 8 completed weeks, "month" the last 6
 * completed months and "year" the last 12, one point a month.
 */
export type GrowthPeriod = "week" | "month" | "year";

export const GROWTH_PERIODS: readonly GrowthPeriod[] = ["week", "month", "year"];

/** A text in both languages. */
type Words = { ar: string; en: string };

/** Where a value is heading this week. */
export type StoryTrend = "rising" | "steady" | "falling";

/**
 * This week's story decisions (the dashboard's "From the growth map"): one line about them, and the
 * value they show with its domain and trend ("Manners · Generosity rising"). Not in the API yet:
 * null until it sends `stories` (asked of Mousa, 14/12).
 */
export type StoryDecisions = {
  line: Words;
  domain: GrowthDomainName;
  value: Words;
  trend: StoryTrend;
};

export type GrowthMap = {
  domains: GrowthDomain[];
  recentEvidence: GrowthEvidence[];
  /** The chosen period's points, oldest first. Empty while the API has no history. */
  history: GrowthWeek[];
  /** The period the history covers: an older API without periods gives weeks. */
  period: GrowthPeriod;
  /** One line about the history in both languages, from the API; null when it sends none. */
  narrative: Words | null;
  /** This week's story decisions; null when the API sends none. */
  stories: StoryDecisions | null;
};

type ApiWords = { ar?: unknown; en?: unknown } | null;

type ApiGrowth = {
  domains: (GrowthDomain & { competencies?: unknown })[];
  recentEvidence: (GrowthEvidence & { result?: unknown; competencyId?: string })[];
  history?: { from: string; to: string; domains: (GrowthWeekDomain & Record<string, unknown>)[] }[];
  period?: string;
  narrative?: ApiWords;
  stories?: { line?: ApiWords; domain?: unknown; value?: ApiWords; trend?: unknown } | null;
};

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

/** The week's story decisions, when the API sends all of their parts. */
export function toStories(value: ApiGrowth["stories"]): StoryDecisions | null {
  const line = toWords(value?.line);
  const storyValue = toWords(value?.value);
  const domain = DOMAIN_NAMES.find((name) => name === value?.domain);
  const trend = TRENDS.find((name) => name === value?.trend);
  return line && storyValue && domain && trend ? { line, domain, value: storyValue, trend } : null;
}

/** The child's Growth Map with the history of one period (GET /api/v1/children/:id/growth). */
export async function getGrowth(
  token: string,
  childId: string,
  period: GrowthPeriod = "week",
): Promise<ApiResult<GrowthMap>> {
  const result = await apiRequest<ApiGrowth>(
    `/api/v1/children/${encodeURIComponent(childId)}/growth?period=${period}`,
    { token },
  );
  if (!result.ok) return result;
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
        }) => ({
          domain,
          status,
          level,
          confidence,
          evidenceCount,
          totalCompetencies,
          assessedCompetencies,
          nextGoal,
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
        domains: domains.map(({ domain, status, level, evidenceCount }) => ({
          domain,
          status,
          level,
          evidenceCount,
        })),
      })),
      period: isPeriod(result.data.period) ? result.data.period : "week",
      narrative: toWords(result.data.narrative),
      stories: toStories(result.data.stories),
    },
  };
}
