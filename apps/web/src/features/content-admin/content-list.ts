import { formatDate } from "@/i18n/format";
import { apiRequest, type ApiResult } from "@/lib/api/client";

// The content admin's Content page (tibyan v2, "content admin" · Content dashboard): the published
// content, found by title or code, a kind, age band, competency, level and when it was last
// edited, 8 at a time, the newest edit first (docs/contracts/content-list.md).

/** Mohd's kinds of content, in the menu's order. */
export const KINDS = ["task", "faith", "manners", "story", "quran", "arabic"] as const;
export type Kind = (typeof KINDS)[number];

export const AGE_BANDS = ["6-8", "9-11", "12-14"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

/** "2 Dec" and "2 ديسمبر", as the design writes them. */
export function dayMonth(locale: "en" | "ar", date: Date) {
  return locale === "en"
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(date)
    : formatDate(locale, date, { day: "numeric", month: "long" });
}

/**
 * "9–11" with an en dash. Ola keeps it left to right in Arabic too, so there it is isolated as
 * left-to-right text (U+2066 … U+2069), or the page's direction would turn it into "11–9".
 */
export const ageLabel = (value: string, locale: "en" | "ar") => {
  const band = value.replace("-", "–");
  return locale === "ar" ? `\u2066${band}\u2069` : band;
};

/** The competencies: the pillars a piece of content works on. */
export const PILLARS = ["faith", "quran", "arabic", "character", "future_skills"] as const;
export type Pillar = (typeof PILLARS)[number];

/** The API's level names; the screen shows them as L1, L2 and L3 (Ola's design). */
export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];

/** "Last edited": today, this week or this month. */
export const EDITED = ["1", "7", "30"] as const;
export type Edited = (typeof EDITED)[number];

export const PAGE_SIZE = 8;

/**
 * Content (every kind), Planets Content (the Faith and Manners lessons, tibyan v2 432-164337) or
 * Missions (the tasks, 432-165028).
 */
export type Scope = "all" | "planets" | "missions";

/** The kinds Planets Content shows; choosing none shows both. */
export const PLANET_KINDS = ["faith", "manners"] as const satisfies readonly Kind[];

/** The planets a mission can be on (Missions' Planet filter), as kinds. */
export const MISSION_PLANETS = [
  "faith",
  "manners",
  "quran",
  "arabic",
] as const satisfies readonly Kind[];

/** Each scope's kinds in its address and Planet or Type filter. */
const SCOPE_KINDS: Record<Scope, readonly Kind[]> = {
  all: KINDS,
  planets: PLANET_KINDS,
  missions: MISSION_PLANETS,
};

/** The story a mission belongs to; after: the child gets it after the story. */
export type MissionStory = { id: string; title: string | null; after: boolean };

export type Filters = {
  search?: string;
  kind?: Kind;
  age?: AgeBand;
  pillar?: Pillar;
  level?: Level;
  edited?: Edited;
};

export type ContentRow = {
  id: string;
  code?: string;
  title: string;
  type: string;
  domain?: string;
  pillars?: string[];
  taskDate?: string | null;
  daily?: boolean;
  story?: MissionStory | null;
  ageBand: string;
  level: string;
  status: string;
  updatedAt: string;
};

export type ContentPage = { items: ContentRow[]; total: number; pages: number };

const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined =>
  list.find((item) => item === value);

/** The filters in the page's address (?q=&type=&age=&competency=&level=&edited=). */
export function filtersFrom(params: URLSearchParams, scope: Scope = "all"): Filters {
  const search = params.get("q")?.trim().slice(0, 100);
  const planets = scope === "planets";
  return {
    search: search || undefined,
    kind: pick(SCOPE_KINDS[scope], params.get("type")),
    age: pick(AGE_BANDS, params.get("age")),
    pillar: planets ? undefined : pick(PILLARS, params.get("competency")),
    // Missions has no Level filter
    level: scope === "missions" ? undefined : pick(LEVELS, params.get("level")),
    edited: pick(EDITED, params.get("edited")),
  };
}

/** The page's address for these filters, from the first page. */
export function paramsOf(filters: Filters, page = 1): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  if (filters.kind) params.set("type", filters.kind);
  if (filters.age) params.set("age", filters.age);
  if (filters.pillar) params.set("competency", filters.pillar);
  if (filters.level) params.set("level", filters.level);
  if (filters.edited) params.set("edited", filters.edited);
  if (page > 1) params.set("page", String(page));
  return params;
}

/** How many of the five filters are on (the search is not one). */
export const filterCount = (filters: Filters) =>
  [filters.kind, filters.age, filters.pillar, filters.level, filters.edited].filter(Boolean).length;

/** A kind as the API's type and domain. */
const KIND_QUERY: Record<Kind, Record<string, string>> = {
  task: { type: "task" },
  story: { type: "story" },
  faith: { type: "lesson", domain: "faith" },
  manners: { type: "lesson", domain: "character" },
  quran: { domain: "quran" },
  arabic: { domain: "arabic" },
};

/** The kind a row shows: a task, a story, else its planet. */
export function kindOf(row: Pick<ContentRow, "type" | "domain">): Kind | undefined {
  if (row.type === "task") return "task";
  if (row.type === "story") return "story";
  if (row.domain === "character") return "manners";
  return pick(KINDS, row.domain ?? null);
}

/** L1, L2 or L3 for a level's name. */
export const levelNumber = (level: string) => LEVELS.indexOf(level as Level) + 1;

/** GET /api/v1/content: one page of the published content. */
export async function listContent(
  token: string,
  filters: Filters,
  page = 1,
  limit = PAGE_SIZE,
  scope: Scope = "all",
): Promise<ApiResult<ContentPage>> {
  // No planet chosen on Planets Content: the Faith and Manners lessons together
  const both = scope === "planets" && !filters.kind;
  // Missions: the tasks, on one planet when one is chosen
  const kindQuery = filters.kind ? KIND_QUERY[filters.kind] : {};
  const asked =
    scope === "missions"
      ? { type: "task", ...(kindQuery.domain ? { domain: kindQuery.domain } : {}) }
      : kindQuery;
  const query = new URLSearchParams({
    status: "published",
    sort: "edited",
    page: String(page),
    limit: String(limit),
    ...asked,
    ...(both ? { type: "lesson", domains: "faith,character" } : {}),
  });
  if (filters.search) query.set("search", filters.search);
  if (filters.age) query.set("ageBand", filters.age);
  if (filters.pillar) query.set("pillar", filters.pillar);
  if (filters.level) query.set("level", filters.level);
  if (filters.edited) query.set("editedWithinDays", filters.edited);

  const result = await apiRequest<{
    total: number;
    pages: number;
    items: (Omit<ContentRow, "id"> & { _id: string })[];
  }>(`/api/v1/content?${query.toString()}`, { token });
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      total: result.data.total,
      pages: result.data.pages,
      items: result.data.items.map(({ _id, ...row }) => ({ ...row, id: _id })),
    },
  };
}
