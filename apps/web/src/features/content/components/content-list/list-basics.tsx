import { createContext, useContext } from "react";
import {
  type ContentPage,
  type ContentRow,
  MENU_KINDS,
  type Scope,
} from "@/features/content/utils/content-list";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { useRowText } from "@/features/content/hooks/use-row-text";

// The content admin's Content page (tibyan v2, "content admin" · Content dashboard, /admin/content):
// what the team sent, with its status (Published, Pending, Declined), newest edit first, 8 at a time.
// Search by title or code, six filters, and Edit on each row. Phones get cards and a filter sheet ("17 · Admin filter states"). The
// filters live in the address, so a reload or a shared link keeps them.

/** The competencies Ola's design offers, in its order: the pillars as the editor names them. */
export const COMPETENCIES = ["faith", "character", "arabic", "quran"] as const;

/** Content, Drafts or In review: the same list with each page's filters and columns. */
export const ScopeContext = createContext<Scope>("all");

/** The page's own words in place of the Content page's. */
export function useWords() {
  const { dict } = useI18n();
  const scope = useContext(ScopeContext);
  const t = dict.contentAdmin.content;
  const d = dict.contentAdmin.drafts;
  const r = dict.contentAdmin.inReview;
  const drafts = scope === "drafts";
  const review = scope === "review";
  const own = drafts ? d : review ? r : null;
  return {
    scope,
    drafts,
    review,
    // Drafts and In review have only two filters: Content type, and Last edited or Submitted
    short: drafts || review,
    edited: review ? r.submitted : t.edited,
    title: own?.title ?? t.title,
    subtitle: own?.subtitle ?? t.subtitle,
    add: t.add,
    addPath: "content/new",
    emptyTitle: own?.emptyTitle ?? t.emptyTitle,
    emptyBody: own?.emptyBody ?? t.emptyBody,
    kind: drafts ? d.kind : review ? r.kind : t.type,
    anyKind: t.allTypes,
    kinds: MENU_KINDS,
  };
}

/** Card: radius/2xl, Elevation/1, on the page's lavender. */
export const CARD =
  "rounded-card bg-surface shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
/** Link (LinkButton): bold, underlined 2px at 3px. */
export const LINK = `rounded-sm font-bold text-link underline decoration-2 underline-offset-[3px] hover:bg-background ${FOCUS_RING}`;

export type State =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; list: ContentPage; page: number };

export const CELL = "px-4 text-sm leading-5 font-medium text-ink";

/** The code, and where a task is: "CW-0124 · Faith planet", or "· Story: The dinner table". */
export function CodeLine({ row, className }: { row: ContentRow; className: string }) {
  const { story, planet } = useRowText(row);
  const place = story ?? planet;
  if (!row.code && !place) return null;
  return (
    <span className={className}>
      {row.code}
      {row.code && place && " · "}
      {place && <bdi>{place}</bdi>}
    </span>
  );
}

/** Type: a grey chip (Manners, Story, Task). */
export function TypeChip({ name }: { name: string }) {
  return (
    <span className="inline-block rounded-sm bg-surface-muted px-2 py-1 text-[13px] leading-5 font-medium whitespace-nowrap text-ink-muted">
      {name}
    </span>
  );
}

/** A row's title. A long one is cut at its own end, also in the other language's table. */
export function RowTitle({ title }: { title: string }) {
  return (
    <span title={title} className="flex text-sm leading-5 font-bold text-ink">
      <bdi className="min-w-0 truncate">{title}</bdi>
    </span>
  );
}
