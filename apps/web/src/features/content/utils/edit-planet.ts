import { apiRequest, type ApiResult } from "@/shared/api/client";
import {
  EMPTY_PLANET,
  FAITH_SOURCES,
  FEWEST_CHOICES,
  MANNERS_PLACES,
  type Planet,
  type PlanetForm,
  type SavedVideo,
  type Words,
  newQuestion,
} from "./add-planet";
import { AGE_BANDS, LEVELS } from "./content-list";

// Edit planet content (tibyan v2, "content admin", 450-189859): a published Faith or Manners lesson
// in the New planet content form. Published content is never changed: Send to review makes a new
// draft version of it (POST /content/:id/new-version), saves the changes there and sends it, so
// children keep the published version until a Review admin approves the new one.

type Both = { en?: string | null; ar?: string | null } | null | undefined;

export type ApiPlanet = {
  _id: string;
  type: string;
  code?: string | null;
  status: string;
  title: string;
  ageBand: string;
  level?: string | null;
  domain: string;
  publishedAt?: string | null;
  updatedAt: string;
  arabic?: { title?: string | null } | null;
  faith?: { source?: string | null; reference?: string | null; learns?: Both } | null;
  manners?: { place?: string | null; situation?: Both; goodManner?: Both } | null;
  material?: {
    questions?: {
      prompt?: Both;
      choices?: { code: string; label?: Both }[];
      answer?: string;
      at?: number;
    }[];
  } | null;
  mission?: { title?: Both; task?: Both } | null;
  video?: SavedVideo | null;
};

export type PlanetMeta = {
  code: string | null;
  publishedAt: string;
  video: SavedVideo | null;
  /** A newer version is already in Drafts or In review, so no other can be made. */
  inProgress: boolean;
};

/** The versions still being worked on, as the API's new-version check counts them. */
const OPEN = ["draft", "in_review", "approved", "rejected"];

/** Whether a newer version is already on its way. */
export async function hasOpenVersion(token: string, id: string) {
  // False when it could not be read: sending to review then finds out
  const versions = await apiRequest<{ versions: { status: string }[] }>(
    `/api/v1/content/${encodeURIComponent(id)}/versions`,
    { token },
  );
  return versions.ok && versions.data.versions.some((item) => OPEN.includes(item.status));
}

export type LoadedPlanet = { form: PlanetForm; planet: Planet; meta: PlanetMeta };

/** Both languages, empty where nothing is saved. */
const words = (value: Both): Words => ({ en: value?.en ?? "", ar: value?.ar ?? "" });
/** The value, when it is one of the list. */
const oneOf = <T extends string>(list: readonly T[], value: string | null | undefined) =>
  list.find((item) => item === value) ?? null;

/** The lesson as the form holds it. */
export function planetFormOf(content: ApiPlanet): PlanetForm {
  const questions = (content.material?.questions ?? []).map((question, index) => {
    const choices = question.choices ?? [];
    const answer = choices.findIndex((choice) => choice.code === question.answer);
    return {
      key: index + 1,
      prompt: words(question.prompt),
      choices: Array.from({ length: Math.max(choices.length, FEWEST_CHOICES) }, (_, place) =>
        words(choices[place]?.label),
      ),
      answer: Math.max(answer, 0),
      at: question.at ?? null,
    };
  });
  return {
    ...EMPTY_PLANET,
    title: content.title,
    arabicTitle: content.arabic?.title ?? "",
    age: oneOf(AGE_BANDS, content.ageBand) ?? EMPTY_PLANET.age,
    level: oneOf(LEVELS, content.level) ?? EMPTY_PLANET.level,
    source: oneOf(FAITH_SOURCES, content.faith?.source),
    reference: content.faith?.reference ?? "",
    learns: words(content.faith?.learns),
    place: oneOf(MANNERS_PLACES, content.manners?.place),
    situation: words(content.manners?.situation),
    goodManner: words(content.manners?.goodManner),
    keepChallenges: questions.length > 0,
    questions: questions.length > 0 ? questions : [newQuestion(1)],
    mission: {
      on: Boolean(content.mission),
      title: words(content.mission?.title),
      does: words(content.mission?.task),
    },
  };
}

/** A published Faith or Manners lesson; anything else is not found. */
export async function loadPlanet(token: string, id: string): Promise<ApiResult<LoadedPlanet>> {
  const path = `/api/v1/content/${encodeURIComponent(id)}`;
  const [found, versions] = await Promise.all([
    apiRequest<{ content: ApiPlanet }>(path, { token }),
    hasOpenVersion(token, id),
  ]);
  if (!found.ok) return found;
  const content = found.data.content;
  const planet = oneOf(["faith", "character"] as const, content.domain);
  if (content.type !== "lesson" || !planet) {
    return { ok: false, error: { kind: "not-found", status: 404 } };
  }
  return {
    ok: true,
    data: {
      form: planetFormOf(content),
      planet,
      meta: {
        code: content.code ?? null,
        // Content from before the date was kept shows when it was last saved
        publishedAt: content.publishedAt ?? content.updatedAt,
        video: content.video ?? null,
        inProgress: versions,
      },
    },
  };
}

/** Makes the draft version the changes go to; 409 when one is already in Drafts or In review. */
export async function startVersion(token: string, id: string): Promise<ApiResult<string>> {
  const result = await apiRequest<{ content: { _id: string } }>(
    `/api/v1/content/${encodeURIComponent(id)}/new-version`,
    { token, method: "POST" },
  );
  return result.ok ? { ok: true, data: result.data.content._id } : result;
}

/** Discard changes: the draft version made for a new video is archived. */
export const discardVersion = (token: string, id: string) =>
  apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(id)}`, { token, method: "DELETE" });
