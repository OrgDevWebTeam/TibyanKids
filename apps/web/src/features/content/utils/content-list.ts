import { formatDate } from "@/shared/i18n/format";
import { apiRequest, type ApiResult } from "@/shared/api/client";

// The content admin's Content page (tibyan v2, "content admin" · Content dashboard): the content that
// was sent, with its status, found by title or code, a kind, age band, competency, level, status and
// when it was last edited, 8 at a time, the newest edit first (docs/contracts/content-list.md).

/** Mohd's kinds of content, in the menu's order. */
export const KINDS = ["task", "family", "faith", "manners", "story", "quran", "arabic"] as const;
export type Kind = (typeof KINDS)[number];

/**
 * The kinds in the Content type menus. Not Quran and Arabic: their lessons come with the app and are
 * on Planets Content.
 */
export const MENU_KINDS = [
  "task",
  "family",
  "faith",
  "manners",
  "story",
] as const satisfies readonly Kind[];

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

/** The API's level names, shown as Beginner, Intermediate and Advanced. */
export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];

/** "Last edited": today, this week or this month. */
export const EDITED = ["1", "7", "30"] as const;
export type Edited = (typeof EDITED)[number];

/**
 * The Content page's statuses, and the API's for each. Pending waits for the reviewer; Approved
 * waits to be published (Mohammad, 2026-12-26: not only Pending). Unsent work is on Drafts.
 */
export const STATUSES = ["published", "approved", "pending", "declined"] as const;
export type Status = (typeof STATUSES)[number];
const STATUS_QUERY: Record<Status, string> = {
  published: "published",
  approved: "approved",
  pending: "in_review",
  declined: "rejected",
};

/** What a row's status is called on the Content page. */
export const statusOf = (row: Pick<ContentRow, "status">): Status =>
  row.status === "published" || row.status === "approved"
    ? row.status
    : row.status === "rejected"
      ? "declined"
      : "pending";

export const PAGE_SIZE = 8;

/**
 * Content (every kind), Drafts (the signed-in person's drafts, 434-165388) or In review (what they
 * sent to review, 434-166809).
 */
export type Scope = "all" | "drafts" | "review";

/** In review's tabs: All, In review, Approved and Rejected. */
export const TABS = ["all", "in_review", "approved", "rejected"] as const;
export type Tab = (typeof TABS)[number];

/** The lessons made in New planet content. */
export const PLANET_KINDS = ["faith", "manners"] as const satisfies readonly Kind[];

/** The story a task belongs to; after: the child gets it after the story. */
export type MissionStory = {
  id: string;
  title: string | null;
  status?: string | null;
  after: boolean;
};

export type Filters = {
  search?: string;
  kind?: Kind;
  age?: AgeBand;
  pillar?: Pillar;
  level?: Level;
  edited?: Edited;
  /** Only on the Content page. */
  status?: Status;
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
  /** Every day a task is given, in order; a starter task has none. */
  taskDates?: string[];
  starter?: boolean;
  daily?: boolean;
  story?: MissionStory | null;
  ageBand: string;
  /** Every age band of a task or a story that is for several. */
  ageBands?: string[];
  level: string;
  /** Every level of a story that is for several. */
  levels?: string[];
  status: string;
  updatedAt: string;
  /** When it was last sent to review (In review). */
  submittedAt?: string | null;
  rejection?: Rejection | null;
};

/** The levels something is for: a story can have several, anything else one or none. */
export const levelsOf = ({ level, levels }: { level?: string | null; levels?: string[] }) => {
  const named = levels?.length ? levels : [level];
  return LEVELS.filter((item) => named.includes(item));
};
/** The age bands something is for: a task or a story can have several. */
export const bandsOf = ({ ageBand, ageBands }: { ageBand: string; ageBands?: string[] }) => {
  const named = ageBands?.length ? ageBands : [ageBand];
  return AGE_BANDS.filter((item) => named.includes(item));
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
  // Drafts has only Content type and Last edited; In review, Content type and Submitted
  const drafts = scope === "drafts" || scope === "review";
  const tab = pick(TABS, params.get("tab"));
  return {
    search: search || undefined,
    kind: pick(MENU_KINDS, params.get("type")),
    age: drafts ? undefined : pick(AGE_BANDS, params.get("age")),
    pillar: drafts ? undefined : pick(PILLARS, params.get("competency")),
    level: drafts ? undefined : pick(LEVELS, params.get("level")),
    edited: pick(EDITED, params.get("edited")),
    status: scope === "all" ? pick(STATUSES, params.get("status")) : undefined,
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
  if (filters.status) params.set("status", filters.status);
  if (filters.tab) params.set("tab", filters.tab);
  if (page > 1) params.set("page", String(page));
  return params;
}

/** How many of the filters are on (the search is not one). */
export const filterCount = (filters: Filters) =>
  [filters.kind, filters.age, filters.pillar, filters.level, filters.status, filters.edited].filter(
    Boolean,
  ).length;

/** A kind as the API's type and domain. */
const KIND_QUERY: Record<Kind, Record<string, string>> = {
  // A family task is a suggestion for the parents, on no planet
  task: { type: "task", family: "false" },
  family: { type: "task", family: "true" },
  story: { type: "story" },
  faith: { type: "lesson", domain: "faith" },
  manners: { type: "lesson", domain: "character" },
  quran: { domain: "quran" },
  arabic: { domain: "arabic" },
};

/** The kind a row shows: a task (a family task when it is on no planet), a story, else its planet. */
export function kindOf(row: Pick<ContentRow, "type" | "domain">): Kind | undefined {
  if (row.type === "task") return row.domain ? "task" : "family";
  if (row.type === "story") return "story";
  if (row.domain === "character") return "manners";
  return pick(KINDS, row.domain ?? null);
}

/** GET /api/v1/content: one page of what was sent, or of my drafts. */
export async function listContent(
  token: string,
  filters: Filters,
  page = 1,
  limit = PAGE_SIZE,
  scope: Scope = "all",
): Promise<ApiResult<ContentPage>> {
  const asked = filters.kind ? KIND_QUERY[filters.kind] : {};
  if (scope === "review") return listSent(token, filters, page, limit);
  const drafts = scope === "drafts";
  const query = new URLSearchParams({
    ...(drafts
      ? { status: "draft", mine: "true" }
      : {
          statuses: filters.status
            ? STATUS_QUERY[filters.status]
            : "published,in_review,approved,rejected",
        }),
    sort: "edited",
    page: String(page),
    limit: String(limit),
    ...asked,
  });
  if (filters.search) query.set("search", filters.search);
  if (filters.age) query.set("ageBand", filters.age);
  if (filters.pillar) query.set("pillar", filters.pillar);
  if (filters.level) query.set("level", filters.level);
  if (filters.edited) query.set("editedWithinDays", filters.edited);

  return readContentPage(token, `/api/v1/content?${query.toString()}`);
}

/** One page of the list from the API, with the rows' ids as id. */
export async function readContentPage(
  token: string,
  path: string,
): Promise<ApiResult<ContentPage>> {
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
  if (kind.family) query.set("family", kind.family);
  if (filters.search) query.set("search", filters.search);
  if (filters.edited) query.set("submittedWithinDays", filters.edited);
  return readContentPage(token, `/api/v1/content/sent?${query.toString()}`);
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

/**
 * Takes published content away from children for good, with its newer version in progress; a story
 * with its tasks.
 */
export const removeContent = (token: string, id: string) =>
  apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(id)}`, { token, method: "DELETE" });

/** Drafts' "Delete draft": the draft goes for good, a story with its draft tasks. */
export const deleteDraft = (token: string, id: string) =>
  apiRequest<{ deleted: string[] }>(`/api/v1/content/${encodeURIComponent(id)}/draft`, {
    token,
    method: "DELETE",
  });
