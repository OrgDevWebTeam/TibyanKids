import { type CalendarDay, addDays, instantOf } from "@/shared/utils/weekly-time";
import { GROUP_LIMITS, type GroupDraft } from "@/features/teacher/api/group-api";
import { MEET_LINK } from "@/features/teacher/api/lesson-api";

// Create group session: what is still wrong with the form, and when the session starts.

export type DraftProblem = "title" | "url" | "date" | "time" | "past" | "far" | "seats";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{2}):(\d{2})/;

/** When the draft starts, in milliseconds; undefined until its date and time are filled in. */
export function startOf({ date, time }: GroupDraft, timeZone: string): number | undefined {
  const day = DATE.exec(date);
  const clock = TIME.exec(time);
  if (!day || !clock) return undefined;
  return instantOf(
    { year: Number(day[1]), month: Number(day[2]), day: Number(day[3]) },
    Number(clock[1]) * 60 + Number(clock[2]),
    timeZone,
  );
}

/** What is still wrong with the draft. */
export function draftProblems(draft: GroupDraft, timeZone: string, now: Date): Set<DraftProblem> {
  const problems = new Set<DraftProblem>();
  if (!draft.title.trim()) problems.add("title");
  if (!MEET_LINK.test(draft.url.trim())) problems.add("url");
  if (!DATE.test(draft.date)) problems.add("date");
  if (!TIME.test(draft.time)) problems.add("time");
  const start = startOf(draft, timeZone);
  if (start !== undefined && start <= now.getTime()) problems.add("past");
  if (start !== undefined && start > now.getTime() + GROUP_LIMITS.daysAhead * 86_400_000) {
    problems.add("far");
  }
  const seats = Number(draft.seats);
  if (!Number.isInteger(seats) || seats < GROUP_LIMITS.minSeats || seats > GROUP_LIMITS.maxSeats) {
    problems.add("seats");
  }
  return problems;
}

/** The last day a session can be planned for, counted from today. */
export const lastDay = (today: CalendarDay): CalendarDay => addDays(today, GROUP_LIMITS.daysAhead);
