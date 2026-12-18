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
  /** The week in a few words ("A Week of Consistent Learning") and a sentence about the child. */
  summaryTitle: Words | null;
  summary: Words | null;
  /** The week's seven days, Monday first, and whether the child learned on each; null in older reports. */
  dailyActivity: DayActivity[] | null;
  /** Each domain's percentage and its change from the week before (#175); null in older reports. */
  subjectPercentages: SubjectPercentage[] | null;
  progress: Words[];
  consistency: Words[];
  reinforcement: Reinforcement[];
  /** About how many minutes a day, over the days with learning (#173); null when there were none. */
  averageMinutes: number | null;
  /** Something to do together, with the activity it points to, its minutes and its domain. */
  recommendedActions: RecommendedAction[];
  /** The "limited evidence" note, or null. */
  message: Words | null;
};

export type DayActivity = { date: string; active: boolean };

/**
 * Something to practise: the design's bold line ("Telling ث from س when reading") and the line under
 * it ("Layla mixed them up in 4 of 10 words"). The API sends only the first for now (asked of Maya).
 */
export type Reinforcement = Words & { detail: Words | null };

export type RecommendedAction = Words & {
  contentId: string;
  /** The activity's minutes, or null when the API does not know them. */
  minutes: number | null;
  /** faith, quran, arabic, character or future_skills, or null. */
  domain: string | null;
  /** What the activity trains, first the main one ("Patience"); empty when the API knows none. */
  competencies: Words[];
};

export type SubjectPercentage = {
  domain: string;
  percentage: number | null;
  change: number | null;
  trend: "improved" | "declined" | "steady" | null;
};

/** One week of the history: whether it has a report, and how much evidence it had. */
export type InsightWeek = {
  from: string;
  to: string;
  hasReport: boolean;
  evidenceStatus: EvidenceStatus | null;
};

type ApiInsight = Omit<
  WeeklyInsight,
  | "recommendedActions"
  | "summaryTitle"
  | "summary"
  | "dailyActivity"
  | "subjectPercentages"
  | "averageMinutes"
  | "reinforcement"
> & {
  reinforcement: (Words & { detail?: Partial<Words> | null })[];
  summaryTitle?: Words | null;
  summary?: Words | null;
  dailyActivity?: DayActivity[] | null;
  subjectPercentages?: (SubjectPercentage & { previousPercentage?: number | null })[] | null;
  learningTime?: { averageMinutes?: number | null; learningDays?: number | null } | null;
  recommendedActions: (Words & {
    contentId: string;
    minutes?: number | null;
    domain?: string | null;
    competencies?: { code: string; name: Words }[];
    reasonRule?: string;
    rulesVersion?: string;
  })[];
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
  const { id, from, to, evidenceStatus, progress, consistency, reinforcement, message } = insight;
  return {
    ok: true,
    data: {
      id,
      from,
      to,
      evidenceStatus,
      summaryTitle: insight.summaryTitle ?? null,
      summary: insight.summary ?? null,
      dailyActivity: insight.dailyActivity?.map(({ date, active }) => ({ date, active })) ?? null,
      subjectPercentages: insight.subjectPercentages?.length
        ? insight.subjectPercentages.map(({ domain, percentage, change, trend }) => ({
            domain,
            percentage: percentage ?? null,
            change: change ?? null,
            trend: trend ?? null,
          }))
        : null,
      progress,
      consistency,
      reinforcement: reinforcement.map(({ en, ar, detail }) => ({
        en,
        ar,
        detail: detail?.en?.trim() && detail.ar?.trim() ? { en: detail.en, ar: detail.ar } : null,
      })),
      averageMinutes: insight.learningTime?.learningDays
        ? minutesOrNull(insight.learningTime.averageMinutes)
        : null,
      recommendedActions: insight.recommendedActions.map(
        ({ en, ar, contentId, minutes, domain, competencies }) => ({
          en,
          ar,
          contentId,
          minutes: minutesOrNull(minutes),
          domain: domain ?? null,
          competencies: (competencies ?? []).map(({ name }) => ({ en: name.en, ar: name.ar })),
        }),
      ),
      message,
    },
  };
}

/** What adding a recommended activity to the family tasks came to. */
export type AddTaskResult = "added" | "already-added" | "gone" | "failed";

/**
 * Adds the report's recommended activity to the child's family tasks (POST
 * /children/:id/insights/weekly/:insightId/tasks/:contentId). The API answers 200 with
 * `duplicate` when the task is already there, and 409 when the activity is no longer published.
 */
export async function addRecommendedTask(
  token: string,
  childId: string,
  insightId: string,
  contentId: string,
): Promise<AddTaskResult> {
  const result = await apiRequest<{ duplicate?: boolean }>(
    `${base(childId)}/${encodeURIComponent(insightId)}/tasks/${encodeURIComponent(contentId)}`,
    { method: "POST", token },
  );
  if (result.ok) return result.data.duplicate ? "already-added" : "added";
  return result.error.status === 409 ? "gone" : "failed";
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
