import { apiRequest, type ApiResult } from "@/lib/api/client";
import {
  COMPETENCIES,
  EMPTY_MISSION,
  type Competency,
  type LinkPlanet,
  type MissionForm,
  type TaskLink,
  type TaskPlace,
  sendToReview,
} from "./add-content";
import { AGE_BANDS, LEVELS } from "./content-list";
import { discardVersion, hasOpenVersion, startVersion } from "./edit-planet";

// Edit task (tibyan v2, "content admin", 438-179819): a published mission of its own (not a
// story's) in Add content's Task form. As with Edit planet content, Send to review makes a new
// draft version, saves the changes there and sends it; children keep the published mission.

export type ApiMission = {
  _id: string;
  type: string;
  code?: string | null;
  title: string;
  ageBand: string;
  /** None for a family task. */
  domain?: string | null;
  pillars?: string[];
  taskText?: string | null;
  ageBands?: string[];
  level?: string | null;
  taskDate?: string | null;
  taskDates?: string[];
  /** Only on tasks from before days were picked: given every day. */
  daily?: boolean;
  starter?: boolean;
  link?: { kind?: "content" | "quran" | "arabic"; contentRoot?: string } | null;
  publishedAt?: string | null;
  updatedAt: string;
  arabic?: { title?: string | null; taskText?: string | null } | null;
};

export type MissionMeta = { code: string | null; publishedAt: string; inProgress: boolean };

export type LoadedMission = { form: MissionForm; meta: MissionMeta };

const competency = (value: string | null | undefined): Competency | null =>
  COMPETENCIES.find((item) => item === value) ?? null;

const LINK_PLANETS: readonly LinkPlanet[] = ["faith", "character", "future_skills"];

function linkOf({ link, domain }: ApiMission): TaskLink | null {
  if (link?.kind === "quran" || link?.kind === "arabic") return { kind: link.kind };
  if (link?.kind !== "content" || !link.contentRoot) return null;
  // A linked task's domain is its content's planet
  const planet = LINK_PLANETS.find((item) => item === domain) ?? "character";
  return { kind: "content", id: link.contentRoot, planet };
}

/** The mission as the form holds it, with every competency it is marked with. */
export function missionFormOf(content: ApiMission): MissionForm {
  const bands = content.ageBands?.length ? content.ageBands : [content.ageBand];
  // A task from before several days could be chosen has one. An old daily task has none: its first
  // day is over, so the author picks new ones.
  const days = content.taskDates?.length
    ? content.taskDates
    : content.taskDate && !content.daily
      ? [content.taskDate.slice(0, 10)]
      : [];
  return {
    ...EMPTY_MISSION,
    title: content.title,
    taskText: content.taskText ?? "",
    arabicTitle: content.arabic?.title ?? "",
    arabicTask: content.arabic?.taskText ?? "",
    planet: content.domain ? competency(content.domain) : "family",
    competencies: (content.pillars ?? []).flatMap((item) => competency(item) ?? []),
    ages: AGE_BANDS.filter((band) => bands.includes(band)),
    level: LEVELS.find((level) => level === content.level) ?? null,
    starter: content.starter ?? false,
    dates: days,
    link: linkOf(content),
  };
}

/**
 * Sends a published task to review for another planet, or for the family tasks: a new version that
 * differs only in its place. `inUse`: it already has a newer version. `form`: it cannot go as it is (an
 * older task with no day, say), so the author has to fill something in first.
 */
export async function moveTask(
  token: string,
  id: string,
  place: TaskPlace,
): Promise<"sent" | "inUse" | "form" | "failed"> {
  const made = await startVersion(token, id);
  if (!made.ok) return made.error.status === 409 ? "inUse" : "failed";
  const moved = await apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(made.data)}`, {
    token,
    method: "PATCH",
    body: { domain: place === "family" ? null : place },
  });
  const sent = moved.ok ? await sendToReview(token, made.data) : moved;
  if (sent.ok) return "sent";
  // Nothing half done is left in Drafts
  await discardVersion(token, made.data);
  return sent.error.status === 409 ? "form" : "failed";
}

/** A published task; anything else is not found. */
export async function loadMission(token: string, id: string): Promise<ApiResult<LoadedMission>> {
  const [found, inProgress] = await Promise.all([
    apiRequest<{ content: ApiMission }>(`/api/v1/content/${encodeURIComponent(id)}`, { token }),
    hasOpenVersion(token, id),
  ]);
  if (!found.ok) return found;
  const content = found.data.content;
  if (content.type !== "task") return { ok: false, error: { kind: "not-found", status: 404 } };
  return {
    ok: true,
    data: {
      form: missionFormOf(content),
      meta: {
        code: content.code ?? null,
        // Content from before the date was kept shows when it was last saved
        publishedAt: content.publishedAt ?? content.updatedAt,
        inProgress,
      },
    },
  };
}
