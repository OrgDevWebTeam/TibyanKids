import { apiRequest, type ApiResult } from "@/shared/api/client";
import { AGE_BANDS, type AgeBand, type Kind, type Level, MENU_KINDS } from "./content-list";

// Add content (tibyan v2, "content admin" · 16 · Add content, /admin/content/new): choose the type,
// then the form for it: Task (the mission) here, Faith and Manners in add-planet.ts
// (docs/contracts/content-add.md).

/** The types to choose from, as the Content page names them (Mohammad): Task is the mission. */
export const CONTENT_TYPES = MENU_KINDS;
/** Quran and Arabic are not in the menu: Planets Content opens them. */
export type ContentType = Kind;

/** The competency chips and the planets, in the design's order, as the API's domains. */
export const COMPETENCIES = ["arabic", "quran", "faith", "character"] as const;
export type Competency = (typeof COMPETENCIES)[number];

export { AGE_BANDS };

/**
 * Where a task is: its planet. "family" is a family task, which is on none: something to do with the
 * child, suggested to the parents.
 */
export type TaskPlace = Competency | "family";

export type MissionForm = {
  title: string;
  taskText: string;
  arabicTitle: string;
  arabicTask: string;
  /** The planet it is done on, or "family". Linked content decides instead, when there is some. */
  planet: TaskPlace | null;
  competencies: Competency[];
  /** Every age band that gets it. */
  ages: AgeBand[];
  /** The level that gets it; null: every level. */
  level: Level | null;
  /** Given once to a new child, instead of on chosen days. */
  starter: boolean;
  /** Each day the child gets it, in order (YYYY-MM-DD). */
  dates: string[];
  /** What the child finishes to complete it; none: the parent confirms it. */
  link: TaskLink | null;
};

/** The day's own Quran or Arabic lesson, or one lesson or story (by what all its versions share). */
export type TaskLink =
  { kind: "quran" } | { kind: "arabic" } | { kind: "content"; id: string; planet: LinkPlanet };
export type LinkPlanet = "faith" | "character" | "future_skills";

/** The most days one task can have (the API's limit). */
export const MOST_DAYS = 60;

export const EMPTY_MISSION: MissionForm = {
  title: "",
  taskText: "",
  arabicTitle: "",
  arabicTask: "",
  planet: null,
  competencies: [],
  ages: ["6-8"],
  level: null,
  starter: false,
  dates: [],
  link: null,
};

/** What can be missing, in the order the form shows it. */
export const MISSING = [
  "title",
  "taskText",
  "arabicTitle",
  "arabicTask",
  "planet",
  "age",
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
    planet: planetOf(form) === null,
    age: form.ages.length === 0,
    date: !form.starter && form.dates.length === 0,
  };
  return MISSING.filter((key) => missing[key]);
}

/** What a draft needs: the API keeps nothing without an English title, a planet and an age band. */
export const draftProblems = (form: MissionForm): Missing[] =>
  missionProblems(form).filter((key) => ["title", "planet", "age"].includes(key));

/** The task's planet: its linked content's, else the one the author chose. */
export const planetOf = ({ link, planet }: Pick<MissionForm, "link" | "planet">) =>
  link ? (link.kind === "content" ? link.planet : link.kind) : planet;

/** The form for a family task: on no planet, with no competency, and nothing completes it. */
export const asFamilyTask = (form: MissionForm): MissionForm => ({
  ...form,
  planet: "family",
  competencies: [],
  link: null,
});
/** The form for a task the child does, which is on a planet. */
export const asTask = (form: MissionForm): MissionForm =>
  form.planet === "family" ? { ...form, planet: null } : form;

/** The task on another planet, which is always one of its competencies. */
export const onPlanet = (form: MissionForm, planet: Competency): Partial<MissionForm> => ({
  planet,
  competencies: COMPETENCIES.filter(
    (item) => item === planet || (item !== form.planet && form.competencies.includes(item)),
  ),
});

/** The API's body: the planet is the main domain, and always one of the pillars. */
export function missionBody(form: MissionForm) {
  const text = (value: string) => (blank(value) ? null : value.trim());
  // draftProblems asks for it before anything is saved
  const place = planetOf(form) ?? "family";
  const planet = place === "family" ? null : place;
  const { link } = form;
  return {
    title: form.title.trim(),
    type: "task",
    ageBand: form.ages[0],
    ageBands: form.ages,
    level: form.level,
    language: "en",
    domain: planet,
    pillars: [...(planet ? [planet] : []), ...form.competencies.filter((item) => item !== planet)],
    taskText: text(form.taskText),
    arabic: { title: text(form.arabicTitle), taskText: text(form.arabicTask) },
    starter: form.starter,
    taskDates: form.starter ? [] : form.dates,
    link:
      link?.kind === "content" ? { kind: link.kind, contentRoot: link.id } : link && { ...link },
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
/**
 * Takes content that waits for the reviewer back to Drafts, so it can change; a story with its
 * missions. 409 once it is published.
 */
export function takeBack(token: string, id: string) {
  return apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(id)}/withdraw`, {
    token,
    method: "PATCH",
  });
}

export function sendToReview(token: string, id: string) {
  return apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(id)}/submit-review`, {
    token,
    method: "PATCH",
  });
}
