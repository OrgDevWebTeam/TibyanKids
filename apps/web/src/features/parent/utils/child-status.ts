import { GROWTH_CARDS, PLANET_BARS, type PlanetBar } from "./growth-cards";
import { type Locale } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/format";
import { type ApiResult, apiRequest } from "@/shared/api/client";

// The child's status at a glance for the dashboard home (Figma "Parent Dashboard", section 1,
// "Status at a glance"): GET /api/v1/children/:id/status (#176). The last 7 days in the family's
// time zone: how many had any learning, whether they held enough to say how the child is
// doing, and per planet the XP earned there as a percentage of a full week, with its change from the
// 7 days before. Only what the card uses.

export type DomainTrend = "improved" | "declined" | "steady";

export type StatusBar = {
  domain: PlanetBar;
  /** 0 to 100, or null when it is not known. */
  percentage: number | null;
  /** Points up or down from the 7 days before, or null when either side has no evidence. */
  change: number | null;
  trend: DomainTrend | null;
};

export type ChildStatus = {
  activeDays: number;
  totalDays: number;
  /** "limited" when the 7 days held too little to say how the child is doing. */
  evidenceStatus: "sufficient" | "limited";
  bars: StatusBar[];
  /** The design's sentence about the child in both languages (Maya); null without it. */
  summary: { ar: string; en: string } | null;
};

/** A domain as the API sends it, in the status and in the weekly report's subjectPercentages. */
export type ApiDomain = {
  domain: string;
  percentage?: number | null;
  change?: number | null;
  trend?: DomainTrend | null;
};

type ApiStatus = Omit<ChildStatus, "bars" | "summary"> & {
  domains: ApiDomain[];
  summary?: { ar?: unknown; en?: unknown } | null;
};

/** The status sentence, when the API sends it in both languages. */
function toSummary(value: ApiStatus["summary"]): ChildStatus["summary"] {
  const ar = typeof value?.ar === "string" ? value.ar.trim() : "";
  const en = typeof value?.en === "string" ? value.en.trim() : "";
  return ar && en ? { ar, en } : null;
}

/**
 * A bar for each of these domains, in their order: the design's four in the weekly report. One the API
 * leaves out has no evidence.
 */
export function statusBars(
  domains: ApiDomain[],
  names: readonly PlanetBar[] = GROWTH_CARDS,
): StatusBar[] {
  return names.map((domain) => {
    const found = domains.find((item) => item.domain === domain);
    return {
      domain,
      percentage: clampPercentage(found?.percentage),
      change: found?.change ?? null,
      trend: found?.trend ?? null,
    };
  });
}

function clampPercentage(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** The design's change chip: "+8%" or "−8%" (a real minus sign); steady and unknown have none. */
export function changeText(
  locale: Locale,
  bar: Pick<StatusBar, "change" | "trend">,
): string | null {
  if (bar.change === null || bar.trend === null || bar.trend === "steady") return null;
  const points = formatNumber(locale, Math.abs(bar.change));
  return `${bar.trend === "improved" ? "+" : "−"}${points}%`;
}

/** The child's status for the last 7 days (GET /api/v1/children/:id/status). */
export async function getChildStatus(
  token: string,
  childId: string,
): Promise<ApiResult<ChildStatus>> {
  const result = await apiRequest<ApiStatus>(
    `/api/v1/children/${encodeURIComponent(childId)}/status`,
    { token },
  );
  if (!result.ok) return result;
  const { activeDays, totalDays, evidenceStatus, domains, summary } = result.data;
  return {
    ok: true,
    data: {
      activeDays: Math.min(activeDays, totalDays),
      totalDays,
      evidenceStatus,
      bars: statusBars(domains ?? [], PLANET_BARS),
      summary: toSummary(summary),
    },
  };
}
