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
 * One completed week of the growth history (BE-18): what the evidence up to that week's end said.
 * `from` and `to` are calendar days ("2026-12-07"), in the family's time zone.
 */
export type GrowthWeek = { from: string; to: string; domains: GrowthWeekDomain[] };

export type GrowthMap = {
  domains: GrowthDomain[];
  recentEvidence: GrowthEvidence[];
  /** The last 8 completed weeks, oldest first. Empty while the API has no history. */
  history: GrowthWeek[];
};

type ApiGrowth = {
  domains: (GrowthDomain & { competencies?: unknown })[];
  recentEvidence: (GrowthEvidence & { result?: unknown; competencyId?: string })[];
  history?: { from: string; to: string; domains: (GrowthWeekDomain & Record<string, unknown>)[] }[];
};

/** The child's Growth Map (GET /api/v1/children/:id/growth). */
export async function getGrowth(token: string, childId: string): Promise<ApiResult<GrowthMap>> {
  const result = await apiRequest<ApiGrowth>(
    `/api/v1/children/${encodeURIComponent(childId)}/growth`,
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
    },
  };
}
