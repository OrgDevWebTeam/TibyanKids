import { type Words } from "./notifications-api";
import { type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { type ApiResult, apiRequest } from "@/lib/api/client";

// The child's weekly report for the parent (BE-12, FE-12): made by the API once a week, for the
// last finished week of the family. Facts only, in both languages. When the week holds too little
// evidence the report says so ("limited") and draws no conclusion. Only the fields the screens use.

export type EvidenceStatus = "sufficient" | "limited";

export type WeeklyInsight = {
  id: string;
  /** YYYY-MM-DD: the week's first and last day, in the family's time zone. */
  from: string;
  to: string;
  evidenceStatus: EvidenceStatus;
  progress: Words[];
  consistency: Words[];
  reinforcement: Words[];
  /** Something to do together, with the activity it points to. */
  recommendedActions: (Words & { contentId: string })[];
  /** The "limited evidence" note, or null. */
  message: Words | null;
};

/** One week of the history: whether it has a report, and how much evidence it had. */
export type InsightWeek = {
  from: string;
  to: string;
  hasReport: boolean;
  evidenceStatus: EvidenceStatus | null;
};

type ApiInsight = Omit<WeeklyInsight, "recommendedActions"> & {
  recommendedActions: (Words & { contentId: string; reasonRule?: string; rulesVersion?: string })[];
};

const base = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}/insights/weekly`;

/**
 * A week's report (GET /children/:id/insights/weekly), the last finished week when `week` is not
 * given. Null when the week has no report (nothing was made for it).
 */
export async function getWeeklyInsight(
  token: string,
  childId: string,
  week?: { from: string; to: string },
): Promise<ApiResult<WeeklyInsight | null>> {
  const query = week ? `?${new URLSearchParams(week)}` : "";
  const result = await apiRequest<{ insight: ApiInsight | null }>(`${base(childId)}${query}`, {
    token,
  });
  if (!result.ok) return result;
  const insight = result.data.insight;
  if (!insight) return { ok: true, data: null };
  const { id, from, to, evidenceStatus, progress, consistency, reinforcement, message } = insight;
  return {
    ok: true,
    data: {
      id,
      from,
      to,
      evidenceStatus,
      progress,
      consistency,
      reinforcement,
      recommendedActions: insight.recommendedActions.map(({ en, ar, contentId }) => ({
        en,
        ar,
        contentId,
      })),
      message,
    },
  };
}

/** The last `weeks` finished weeks, newest first (GET /children/:id/insights/weekly/history). */
export async function listInsightWeeks(
  token: string,
  childId: string,
  weeks = 12,
): Promise<ApiResult<InsightWeek[]>> {
  const result = await apiRequest<{ weeks: InsightWeek[] }>(
    `${base(childId)}/history?weeks=${weeks}`,
    { token },
  );
  return result.ok ? { ok: true, data: result.data.weeks } : result;
}

/**
 * A family day (YYYY-MM-DD) as the report period shows it: "23 Nov 2026" ("23 نوفمبر 2026"). The
 * design writes the day first in English too (British order). The day is not a moment, so it is
 * read and written in UTC: it stays the same day in every time zone.
 */
export function formatDay(locale: Locale, day: string): string {
  return dayText(locale, day, { year: "numeric" });
}

/** The insight card's week: "16 Nov–22 Nov" ("16 نوفمبر–22 نوفمبر"). */
export function formatWeek(locale: Locale, week: { from: string; to: string }): string {
  return `${dayText(locale, week.from)}–${dayText(locale, week.to)}`;
}

function dayText(locale: Locale, day: string, options: Intl.DateTimeFormatOptions = {}): string {
  const date = new Date(`${day}T00:00:00Z`);
  return locale === "en"
    ? new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
        ...options,
      }).format(date)
    : formatDate(locale, date, { day: "numeric", month: "long", timeZone: "UTC", ...options });
}
