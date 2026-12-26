import { type ApiResult, apiRequest } from "@/lib/api/client";

// The family loop (FR-FAM-001 to FR-FAM-003, API-005): after a lesson, the child gets a home
// mission; the parent says how it went (an observation). Only the fields the screens use.

/** What a parent saw: on their own, after a reminder, or not yet. The API's own values. */
export const OBSERVATIONS = ["independent", "reminder", "not_observed"] as const;
export type Observation = (typeof OBSERVATIONS)[number];

/** The longest note the API keeps with an observation. */
export const NOTE_MAX_LENGTH = 500;

/** open (waiting for the parent), done (observed) or ended (not observed in time). */
export type MissionStatus = "pending" | "completed" | "expired";

/** The growth domains a mission belongs to, as the API names them. */
export type MissionDomain = "faith" | "quran" | "arabic" | "character" | "future_skills";

export type FamilyMission = {
  /** The assignment's id: the parent observes this. */
  id: string;
  status: MissionStatus;
  title: string;
  description: string;
  estimatedMinutes?: number;
  domain?: MissionDomain;
  /** The one note the parent can add after the answer (#186). */
  additionalNote?: string;
  /** When the mission was given (ISO time). */
  assignedAt: string;
  /** When the parent answered (ISO time), if they did. */
  completedAt?: string;
  observation?: { status: Observation; note?: string };
  /** When it was done (ISO time), null when not yet or when the parent said "Not yet". */
  childDoneAt?: string | null;
  /** The title in Arabic, when the content has one. */
  arabicTitle?: string;
  /** What the child does, in each language it is written in. */
  text?: { en: string | null; ar: string | null };
  /** Given today, by the family's own time zone. */
  today?: boolean;
  /** What completes it on its own; without it the parent confirms it. */
  link?: MissionLink;
  /** A suggestion for the parent to do that day: they mark it done, and the child does not see it. */
  forParent?: boolean;
  /** The story it came with. */
  story?: MissionStory;
};

/** A story, and what its author says to the parents about it (its outcomes). */
export type MissionStory = {
  title: { en: string; ar: string | null };
  notes: { en: string; ar: string | null }[];
};

/** The planet, and the lesson or story in it (none for the day's own Quran or Arabic lesson). */
export type MissionLink = {
  planet: "quran" | "arabic" | "faith" | "character" | "story" | null;
  contentId: string | null;
  title: { en: string; ar: string | null } | null;
};

/** A task's words in the app's language, else in the one it is written in. */
export function missionWords(
  mission: Pick<FamilyMission, "title" | "arabicTitle" | "description" | "text">,
  locale: "en" | "ar",
) {
  const { text } = mission;
  const task = locale === "ar" ? (text?.ar ?? text?.en) : (text?.en ?? text?.ar);
  return {
    title: (locale === "ar" && mission.arabicTitle) || mission.title,
    /** What the child does; tasks from before it was kept have only a description. */
    task: task || mission.description,
  };
}

/** The pet's meals of today: `total` is the tasks given today, one meal for each one done. */
export type Meals = { eaten: number; total: number };

/** The week's value (#178): its name and how many of its missions were given and done. */
export type WeeklyValue = {
  name: { ar: string; en: string };
  /** The design's line under the name (Maya); null without it. */
  description: { ar: string; en: string } | null;
  total: number;
  done: number;
};

type ApiWeeklyValue = {
  name: { ar: string; en: string };
  description?: { ar?: string; en?: string } | null;
  totalTasks: number;
  completedTasks: number;
} | null;

/** A week's missions and its value, if the week has one. */
export type MissionsWeek = {
  missions: FamilyMission[];
  weeklyValue?: WeeklyValue;
  /** The pet's meals of today. */
  meals?: Meals;
};

type ApiMission = {
  id: string;
  status: MissionStatus;
  assignedAt: string;
  completedAt: string | null;
  /** The API calls missions tasks since #119. */
  task: {
    title: string;
    description?: string | null;
    estimatedMinutes?: number;
    domain?: MissionDomain | null;
    arabicTitle?: string | null;
    text?: { en: string | null; ar: string | null };
  } | null;
  today?: boolean;
  link?: MissionLink | null;
  forParent?: boolean;
  story?: MissionStory | null;
  observation: {
    status: Observation;
    note?: string | null;
    additionalNote?: string | null;
  } | null;
  childDoneAt?: string | null;
};

function toFamilyMission(item: ApiMission): FamilyMission {
  return {
    id: item.id,
    status: item.status,
    title: item.task?.title ?? "",
    description: item.task?.description ?? "",
    estimatedMinutes: item.task?.estimatedMinutes,
    domain: item.task?.domain ?? undefined,
    assignedAt: item.assignedAt,
    completedAt: item.completedAt ?? undefined,
    observation: item.observation
      ? {
          status: item.observation.status,
          note: item.observation.note ?? undefined,
        }
      : undefined,
    additionalNote: item.observation?.additionalNote ?? undefined,
    ...(item.childDoneAt !== undefined ? { childDoneAt: item.childDoneAt } : {}),
    ...(item.task?.arabicTitle ? { arabicTitle: item.task.arabicTitle } : {}),
    ...(item.task?.text ? { text: item.task.text } : {}),
    ...(item.today !== undefined ? { today: item.today } : {}),
    ...(item.link ? { link: item.link } : {}),
    ...(item.forParent ? { forParent: true } : {}),
    ...(item.story ? { story: item.story } : {}),
  };
}

/**
 * A child's missions, newest first (GET /api/v1/children/:id/tasks): the last 50, or with `week`
 * (any day of it, YYYY-MM-DD) every mission given that week (#167).
 */
export async function listMissions(
  token: string,
  childId: string,
  week?: string,
): Promise<ApiResult<MissionsWeek>> {
  const query = week ? `?week=${encodeURIComponent(week)}` : "";
  const result = await apiRequest<{
    tasks: ApiMission[];
    weeklyValue?: ApiWeeklyValue;
    meals?: Meals;
  }>(`/api/v1/children/${encodeURIComponent(childId)}/tasks${query}`, { token });
  return result.ok
    ? {
        ok: true,
        // A mission whose content was removed has no title, so it cannot be shown.
        data: {
          missions: result.data.tasks.filter((item) => item.task).map(toFamilyMission),
          weeklyValue: toWeeklyValue(result.data.weeklyValue),
          ...(result.data.meals ? { meals: result.data.meals } : {}),
        },
      }
    : result;
}

function toWeeklyValue(value: ApiWeeklyValue | undefined): WeeklyValue | undefined {
  if (!value?.name.en || !value.name.ar) return undefined;
  const ar = value.description?.ar?.trim();
  const en = value.description?.en?.trim();
  return {
    name: value.name,
    description: ar && en ? { ar, en } : null,
    total: value.totalTasks,
    done: value.completedTasks,
  };
}

const NOTE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Whether a note can still be added: once, in the 24 hours after the answer (the designer, 14/12). */
export function canAddNote(mission: FamilyMission, now: Date): boolean {
  return (
    mission.status === "completed" &&
    mission.observation !== undefined &&
    !mission.additionalNote &&
    mission.completedAt !== undefined &&
    now.getTime() - new Date(mission.completedAt).getTime() < NOTE_WINDOW_MS
  );
}

/**
 * Adds a note to an answered mission (PATCH /api/v1/children/:id/tasks/:assignmentId/observation).
 * 409 when the 24 hours are over or it already has one; the same note again is saved only once.
 */
export function addMissionNote(
  token: string,
  childId: string,
  missionId: string,
  note: string,
): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>(
    `/api/v1/children/${encodeURIComponent(childId)}/tasks/${encodeURIComponent(missionId)}/observation`,
    { method: "PATCH", token, body: { note } },
  );
}

export type NewObservation = {
  status: Observation;
  note?: string;
  /** Made once per answer, so sending it again (after a lost reply) saves it only once. */
  clientObservationId: string;
};

/** Saves the parent's observation (POST /api/v1/children/:id/tasks/:assignmentId/observe). */
export function observeMission(
  token: string,
  childId: string,
  missionId: string,
  observation: NewObservation,
): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>(
    `/api/v1/children/${encodeURIComponent(childId)}/tasks/${encodeURIComponent(missionId)}/observe`,
    { method: "POST", token, body: observation },
  );
}

/** The parent did what was suggested to them (POST /api/v1/children/:id/tasks/:assignmentId/done). */
export function finishSuggestion(
  token: string,
  childId: string,
  missionId: string,
): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>(
    `/api/v1/children/${encodeURIComponent(childId)}/tasks/${encodeURIComponent(missionId)}/done`,
    { method: "POST", token },
  );
}

/**
 * The mission to show after a lesson on a planet (POST /api/v1/children/:id/tasks/after-planet): the
 * one of that domain the child still has to do, or a new one. Null when there is none.
 */
export async function getPlanetMission(
  token: string,
  childId: string,
  domain: MissionDomain,
  /** The lesson just finished: its own mission comes first. */
  lessonId?: string,
): Promise<ApiResult<FamilyMission | null>> {
  const result = await apiRequest<{ task: ApiMission | null }>(
    `/api/v1/children/${encodeURIComponent(childId)}/tasks/after-planet`,
    { method: "POST", token, body: lessonId ? { domain, lessonId } : { domain } },
  );
  if (!result.ok) return result;
  const { task } = result.data;
  return { ok: true, data: task?.task ? toFamilyMission(task) : null };
}
