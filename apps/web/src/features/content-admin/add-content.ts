import { apiRequest, type ApiResult } from "@/lib/api/client";
import { AGE_BANDS, type AgeBand, KINDS, type Kind } from "./content-list";

// Add content (tibyan v2, "content admin" · 16 · Add content, /admin/content/new): choose the type,
// then the form for it: Task (the mission) here, Faith and Manners in add-planet.ts
// (docs/contracts/content-add.md). Quran, Arabic and Story wait for their design.

/** The six types, as the Content page names them (Mohammad): Task is the mission. */
export const CONTENT_TYPES = KINDS;
export type ContentType = Kind;

/** The competency chips and the planets, in the design's order, as the API's domains. */
export const COMPETENCIES = ["arabic", "quran", "faith", "character"] as const;
export type Competency = (typeof COMPETENCIES)[number];

export { AGE_BANDS };

export type MissionForm = {
  title: string;
  taskText: string;
  arabicTitle: string;
  arabicTask: string;
  competencies: Competency[];
  age: AgeBand;
  planet: Competency | null;
  daily: boolean;
  /** YYYY-MM-DD */
  date: string | null;
};

export const EMPTY_MISSION: MissionForm = {
  title: "",
  taskText: "",
  arabicTitle: "",
  arabicTask: "",
  competencies: [],
  age: "6-8",
  planet: null,
  daily: true,
  date: null,
};

/** What can be missing, in the order the form shows it. */
export const MISSING = [
  "title",
  "taskText",
  "arabicTitle",
  "arabicTask",
  "planet",
  "date",
] as const;
export type Missing = (typeof MISSING)[number];

const blank = (text: string) => text.trim() === "";

/** Everything the mission needs before it goes to review (Ola's "Fix 3 things"). */
export function missionProblems(form: MissionForm): Missing[] {
  const missing: Record<Missing, boolean> = {
    title: blank(form.title),
    taskText: blank(form.taskText),
    arabicTitle: blank(form.arabicTitle),
    arabicTask: blank(form.arabicTask),
    planet: form.planet === null,
    date: form.date === null,
  };
  return MISSING.filter((key) => missing[key]);
}

/** What a draft needs: the API keeps nothing without an English title and a planet. */
export const draftProblems = (form: MissionForm): Missing[] =>
  missionProblems(form).filter((key) => key === "title" || key === "planet");

/** The API's body: the planet is the main domain, and always one of the pillars. */
export function missionBody(form: MissionForm) {
  const text = (value: string) => (blank(value) ? null : value.trim());
  const planet = form.planet ?? "faith";
  return {
    title: form.title.trim(),
    type: "task",
    ageBand: form.age,
    language: "en",
    domain: planet,
    pillars: [planet, ...form.competencies.filter((item) => item !== planet)],
    taskText: text(form.taskText),
    arabic: { title: text(form.arabicTitle), taskText: text(form.arabicTask) },
    daily: form.daily,
    taskDate: form.date,
  };
}

type Saved = { content: { _id: string; updatedAt: string } };

/** Saves a draft: creates it the first time, then changes it. */
export async function saveContent(
  token: string,
  body: Record<string, unknown> & { type: string },
  id: string | null,
): Promise<ApiResult<{ id: string; savedAt: string }>> {
  const result = id
    ? await apiRequest<Saved>(`/api/v1/content/${encodeURIComponent(id)}`, {
        token,
        method: "PATCH",
        // The type cannot change once it is saved
        body: { ...body, type: undefined },
      })
    : await apiRequest<Saved>("/api/v1/content", { token, method: "POST", body });
  if (!result.ok) return result;
  return {
    ok: true,
    data: { id: result.data.content._id, savedAt: result.data.content.updatedAt },
  };
}

/** Saves the mission as a draft. */
export const saveMission = (token: string, form: MissionForm, id: string | null) =>
  saveContent(token, missionBody(form), id);

/** Sends a saved draft to a Review admin. */
export function sendToReview(token: string, id: string) {
  return apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(id)}/submit-review`, {
    token,
    method: "PATCH",
  });
}
