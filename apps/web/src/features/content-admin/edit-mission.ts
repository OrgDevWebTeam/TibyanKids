import { apiRequest, type ApiResult } from "@/lib/api/client";
import { COMPETENCIES, EMPTY_MISSION, type Competency, type MissionForm } from "./add-content";
import { AGE_BANDS } from "./content-list";
import { hasOpenVersion } from "./edit-planet";

// Edit mission (tibyan v2, "content admin", 438-179819): a published mission of its own (not a
// story's) in Add content's Task form. As with Edit planet content, Send to review makes a new
// draft version, saves the changes there and sends it; children keep the published mission.

export type ApiMission = {
  _id: string;
  type: string;
  code?: string | null;
  title: string;
  ageBand: string;
  domain: string;
  pillars?: string[];
  taskText?: string | null;
  daily?: boolean;
  taskDate?: string | null;
  publishedAt?: string | null;
  updatedAt: string;
  arabic?: { title?: string | null; taskText?: string | null } | null;
};

export type MissionMeta = { code: string | null; publishedAt: string; inProgress: boolean };

export type LoadedMission = { form: MissionForm; meta: MissionMeta };

const competency = (value: string | null | undefined): Competency | null =>
  COMPETENCIES.find((item) => item === value) ?? null;

/** The mission as the form holds it: its planet and every competency it is marked with. */
export function missionFormOf(content: ApiMission): MissionForm {
  return {
    ...EMPTY_MISSION,
    title: content.title,
    taskText: content.taskText ?? "",
    arabicTitle: content.arabic?.title ?? "",
    arabicTask: content.arabic?.taskText ?? "",
    competencies: (content.pillars ?? []).flatMap((item) => competency(item) ?? []),
    age: AGE_BANDS.find((band) => band === content.ageBand) ?? EMPTY_MISSION.age,
    planet: competency(content.domain),
    daily: content.daily ?? false,
    date: content.taskDate?.slice(0, 10) ?? null,
  };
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
