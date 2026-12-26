import { type ApiDomain } from "@/features/growth/child-status";
import {
  type MissionDomain,
  type MissionStory,
  type Observation,
} from "@/features/missions/missions-api";
import { type ApiResult, apiRequest } from "@/lib/api/client";
import { type DayActivity } from "@/features/notifications/weekly-insights";

// What happened in one week, for the Weekly reports page: GET
// /api/v1/children/:id/insights/weekly/overview. Unlike the report, the API has it for the week that is
// not over yet too.

export type WeekTask = {
  id: string;
  title: { en: string; ar: string | null };
  /** What it says to do, in each language it is written in. */
  text: { en: string | null; ar: string | null };
  /** A suggestion for the parent, not a task of the child's. */
  forParent: boolean;
  /** The story it came with, and what its author says to the parents about it. */
  story?: MissionStory | null;
  domain: MissionDomain | null;
  /** When it was given (ISO time). */
  assignedAt: string;
  done: boolean;
  observation: Observation | null;
};

/** A recording a teacher checked, or what they wrote after a lesson ("session"). */
export type WeekReview = {
  id: string;
  kind: "quran" | "arabic" | "session";
  surah: { en: string; ar: string } | null;
  ayah: number | null;
  /** The Arabic word or sentence that was read. */
  text: string | null;
  decision: "correct" | "needs_practice" | "poor_audio" | null;
  comment: string | null;
  /** The recording it is about; null for a lesson. */
  attemptId?: string | null;
  /** What the teacher said; null when they left no voice. */
  voice?: { available: boolean } | null;
  teacherName: string | null;
  at: string;
};

export type WeekOverview = {
  from: string;
  to: string;
  today: string;
  /** The week is not over. */
  current: boolean;
  progress: ApiDomain[];
  dailyActivity: DayActivity[];
  tasks: WeekTask[];
  reviews: WeekReview[];
};

/** The week's overview; this week's when `week` is not given. */
export async function getWeekOverview(
  token: string,
  childId: string,
  week?: { from: string; to: string },
): Promise<ApiResult<WeekOverview>> {
  const query = week ? `?${new URLSearchParams({ from: week.from, to: week.to })}` : "";
  const result = await apiRequest<{ week: WeekOverview }>(
    `/api/v1/children/${encodeURIComponent(childId)}/insights/weekly/overview${query}`,
    { token },
  );
  return result.ok ? { ok: true, data: result.data.week } : result;
}

/** Nothing happened in the week, so there is nothing for its cards to show. */
export const isEmptyWeek = (week: WeekOverview) =>
  week.tasks.length === 0 &&
  week.reviews.length === 0 &&
  week.dailyActivity.every((day) => !day.active) &&
  week.progress.every((item) => !item.percentage);

export type WeekDayState = "active" | "rest" | "upcoming";

/** A day is a rest day once it is over: today without learning yet is still to come. */
export function weekDayStates(week: Pick<WeekOverview, "dailyActivity" | "today">) {
  return week.dailyActivity.map(({ date, active }) => {
    const state: WeekDayState = active ? "active" : date < week.today ? "rest" : "upcoming";
    return { date, state };
  });
}
