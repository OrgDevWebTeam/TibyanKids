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
 * Content (every kind), Planets Content (the Faith and Manners lessons, tibyan v2 432-164337),
 * Missions (the tasks, 432-165028), Drafts (the signed-in person's drafts, 434-165388) or In
 * review (what they sent to review, 434-166809).
 */
export type Scope = "all" | "planets" | "missions" | "drafts" | "review";

/** In review's tabs: All, In review, Approved and Rejected. */
export const TABS = ["all", "in_review", "approved", "rejected"] as const;
export type Tab = (typeof TABS)[number];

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
  drafts: KINDS,
  review: KINDS,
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
  /** In review's tab; none is All. */
  tab?: Exclude<Tab, "all">;
};

/** Why a reviewer sent the content back, and who did it. */
export type Rejection = { notes: string[]; by: { name: string } | null; at: string };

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
  /** When it was last sent to review (In review). */
  submittedAt?: string | null;
  rejection?: Rejection | null;
};

export type ContentPage = {
  items: ContentRow[];
  total: number;
  pages: number;
  /** In review: how many each tab holds. */
  counts?: Record<Tab, number>;
};

const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined =>
  list.find((item) => item === value);

/** The filters in the page's address (?q=&type=&age=&competency=&level=&edited=). */
export function filtersFrom(params: URLSearchParams, scope: Scope = "all"): Filters {
  const search = params.get("q")?.trim().slice(0, 100);
  const planets = scope === "planets";
  // Drafts has only Content type and Last edited; In review, Content type and Submitted
  const drafts = scope === "drafts" || scope === "review";
  const tab = pick(TABS, params.get("tab"));
  return {
    search: search || undefined,
    kind: pick(SCOPE_KINDS[scope], params.get("type")),
    age: drafts ? undefined : pick(AGE_BANDS, params.get("age")),
    pillar: planets || drafts ? undefined : pick(PILLARS, params.get("competency")),
    // Missions has no Level filter
    level: scope === "missions" || drafts ? undefined : pick(LEVELS, params.get("level")),
    edited: pick(EDITED, params.get("edited")),
    tab: scope === "review" && tab !== "all" ? tab : undefined,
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
  if (filters.tab) params.set("tab", filters.tab);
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

/** GET /api/v1/content: one page of the published content, or of my drafts on Drafts. */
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
  if (scope === "review") return listSent(token, filters, page, limit);
  const drafts = scope === "drafts";
  const query = new URLSearchParams({
    status: drafts ? "draft" : "published",
    ...(drafts ? { mine: "true" } : {}),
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

  return read(token, `/api/v1/content?${query.toString()}`);
}

/** One page of the list from the API, with the rows' ids as id. */
async function read(token: string, path: string): Promise<ApiResult<ContentPage>> {
  const result = await apiRequest<{
    total: number;
    pages: number;
    counts?: Record<Tab, number>;
    items: (Omit<ContentRow, "id"> & { _id: string })[];
  }>(path, { token });
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      total: result.data.total,
      pages: result.data.pages,
      ...(result.data.counts ? { counts: result.data.counts } : {}),
      items: result.data.items.map(({ _id, ...row }) => ({ ...row, id: _id })),
    },
  };
}

/**
 * GET /api/v1/content/sent: In review's list, what the signed-in person sent to review, newest
 * first, with each tab's count (docs/contracts/content-in-review.md).
 */
function listSent(token: string, filters: Filters, page: number, limit: number) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (filters.tab) query.set("tab", filters.tab);
  const kind = filters.kind ? KIND_QUERY[filters.kind] : {};
  if (kind.type) query.set("type", kind.type);
  if (kind.domain) query.set("domain", kind.domain);
  if (filters.search) query.set("search", filters.search);
  if (filters.edited) query.set("submittedWithinDays", filters.edited);
  return read(token, `/api/v1/content/sent?${query.toString()}`);
}

/** "Today, 11:05", "Yesterday" or "28 Nov" (Drafts' Last edited), where the reader is. */
export function editedText(
  locale: "en" | "ar",
  value: string,
  words: { today: string; yesterday: string },
  now = new Date(),
) {
  const date = new Date(value);
  const day = (moment: Date) =>
    new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86_400_000);
  if (days === 0) {
    const time = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "ar", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
    return words.today.replace("{time}", time);
  }
  if (days === 1) return words.yesterday;
  return dayMonth(locale, date);
}

/** Drafts' "Delete draft": the draft goes for good, a story with its draft missions. */
export const deleteDraft = (token: string, id: string) =>
  apiRequest<{ deleted: string[] }>(`/api/v1/content/${encodeURIComponent(id)}/draft`, {
    token,
    method: "DELETE",
  });
