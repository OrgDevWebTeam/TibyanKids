import { type Words } from "@/shared/api/notifications-api";
import { type Locale } from "@/shared/i18n/config";
import { formatDate } from "@/shared/i18n/format";
import { type ApiResult, apiRequest } from "@/shared/api/client";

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
  /** The week in a few words ("A Week of Consistent Learning") and a sentence about the child. */
  summaryTitle: Words | null;
  summary: Words | null;
  progress: Words[];
  /** Something to do together, with its minutes and its domain. */
  recommendedActions: RecommendedAction[];
  /** About how many minutes a day, over the days with learning (#173); null when there were none. */
  averageMinutes: number | null;
  /** The "limited evidence" note, or null. */
  message: Words | null;
};

export type RecommendedAction = Words & {
  contentId: string;
  /** The activity's minutes, or null when the API does not know them. */
  minutes: number | null;
  /** faith, quran, arabic, character or future_skills, or null. */
  domain: string | null;
};

export type DayActivity = { date: string; active: boolean };

/** One week of the history: whether it has a report, and how much evidence it had. */
export type InsightWeek = {
  from: string;
  to: string;
  hasReport: boolean;
  evidenceStatus: EvidenceStatus | null;
  /** The week that is not over: it has an overview, and no report yet. */
  current?: true;
};

type ApiInsight = Omit<
  WeeklyInsight,
  "summaryTitle" | "summary" | "averageMinutes" | "recommendedActions"
> & {
  recommendedActions?: (Words & {
    contentId: string;
    minutes?: number | null;
    domain?: string | null;
  })[];
  summaryTitle?: Words | null;
  summary?: Words | null;
  learningTime?: { averageMinutes?: number | null; learningDays?: number | null } | null;
};

/** A whole number of minutes above 0, or null. */
function minutesOrNull(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const minutes = Math.round(value);
  return minutes > 0 ? minutes : null;
}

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
  const { id, from, to, evidenceStatus, progress, message } = insight;
  return {
    ok: true,
    data: {
      id,
      from,
      to,
      evidenceStatus,
      summaryTitle: insight.summaryTitle ?? null,
      summary: insight.summary ?? null,
      progress,
      recommendedActions: (insight.recommendedActions ?? []).map(
        ({ en, ar, contentId, minutes, domain }) => ({
          en,
          ar,
          contentId,
          minutes: minutesOrNull(minutes),
          domain: domain ?? null,
        }),
      ),
      averageMinutes: insight.learningTime?.learningDays
        ? minutesOrNull(insight.learningTime.averageMinutes)
        : null,
      message,
    },
  };
}

/** This week, then the last `weeks` finished ones, newest first (GET /children/:id/insights/weekly/history). */
export async function listInsightWeeks(
  token: string,
  childId: string,
  weeks = 12,
): Promise<ApiResult<InsightWeek[]>> {
  const result = await apiRequest<{ weeks: InsightWeek[]; current?: { from: string; to: string } }>(
    `${base(childId)}/history?weeks=${weeks}`,
    { token },
  );
  if (!result.ok) return result;
  const { weeks: finished, current } = result.data;
  const thisWeek: InsightWeek[] = current
    ? [{ ...current, hasReport: false, evidenceStatus: null, current: true }]
    : [];
  return { ok: true, data: [...thisWeek, ...finished] };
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
