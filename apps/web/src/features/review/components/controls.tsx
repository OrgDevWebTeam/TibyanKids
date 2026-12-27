import { useCallback, useState, useEffect, type ReactNode } from "react";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { Skeleton, AlertBanner } from "@tibyan/ui";
import { apiRequest, type ApiResult } from "@/shared/api/client";
import { useI18n } from "@/shared/i18n/locale-data";
import { useReview } from "@/features/review/pages/review-layout";
export const panel = "rounded-[20px] border border-line bg-surface p-5";
export const controls = "flex flex-wrap items-end gap-3";
export const field =
  "block w-full min-w-0 rounded-control border border-line bg-surface px-3 py-2 text-ink";
export const button =
  "rounded-control bg-primary px-4 py-2 font-bold text-white disabled:opacity-50";
export const link =
  "rounded-control px-2 py-2 font-bold text-primary underline disabled:opacity-50";
/** A row's action: Open, Review, Details. */
export const rowButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-control border border-primary/40 bg-surface px-4 text-sm font-bold whitespace-nowrap text-primary hover:bg-secondary disabled:opacity-50 " +
  FOCUS_RING;
/** The content type in a table: Lesson, Story, Task. */
export const chip =
  "inline-block rounded-md border border-line bg-background px-2.5 py-1 text-xs font-bold whitespace-nowrap text-ink";
/** The second line of a table's first cell: the code, who, how many. */
export const sub = "block text-xs font-medium text-ink-muted";
/** A table's header row and cells, as on Reported content. */
export const tableLook =
  "w-full min-w-[760px] text-start [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle [&_th]:px-4 [&_th]:py-3 [&_th]:text-start";

/** A list the API gives whole, shown a page at a time. A change of `reset` goes back to the first. */
export function usePages<T>(rows: T[] | undefined, reset: string, size = 8) {
  const [page, setPage] = useState(1);
  const [was, setWas] = useState(reset);
  if (was !== reset) {
    setWas(reset);
    setPage(1);
  }
  const total = rows?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / size));
  const at = Math.min(page, pages);
  return {
    shown: rows?.slice((at - 1) * size, at * size) ?? [],
    pager: { page: at, pages, total },
    size,
    change: (_key: string, value: string) => setPage(Number(value) || 1),
  };
}

export type Domain = "faith" | "arabic" | "quran" | "character" | "future_skills";
export type Kind = "lesson" | "story" | "task" | "quran_task" | "activity";
export type Entry = { _id: string; code: string; name: { ar: string; en: string } };
// The content levels by name, as the API gives them (docs/contracts/child-level.md)
export const levels = ["beginner", "intermediate", "advanced"];
/** A choice from a list, with its title. */
export function Select({
  title,
  value,
  options,
  change,
  required = false,
  allLabel,
  labels,
}: {
  /** Each option's words, where the dictionary's own are not the ones. */
  labels?: Record<string, string>;
  title: string;
  value: string;
  options: string[];
  change: (v: string) => void;
  required?: boolean;
  /** The first option, "All types"; "All" without one. */
  allLabel?: string;
}) {
  const t = useI18n().dict.reviewAdmin;
  return (
    <label className="min-w-0 text-sm font-bold">
      {title}
      <select
        className={field + " mt-1 font-normal"}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {!required && <option value="">{allLabel ?? t.all}</option>}
        {options.map((o) => (
          <option key={o} value={o}>
            {labels?.[o] ?? t[o as keyof typeof t] ?? o}
          </option>
        ))}
      </select>
    </label>
  );
}
// Only reload the server's decision. A day change must never submit a publication.
export function useDayRefresh(delay: number | undefined, reload: () => void) {
  useEffect(() => {
    if (delay === undefined) return;
    const due = Date.now() + delay;
    const timer = window.setTimeout(reload, delay);
    const resume = () => {
      if (Date.now() >= due) reload();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [delay, reload]);
}
/** Reads a list of the review pages. */
export function useList<T>(path: string) {
  const { token } = useReview();
  const t = useI18n().dict.reviewAdmin;
  const [state, setState] = useState<{ path: string; result: ApiResult<T> }>();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => {
    setState(undefined);
    setRevision((n) => n + 1);
  }, []);
  useEffect(() => {
    let current = true;
    void apiRequest<T>("/api/v1/content/" + path, { token }).then((result) => {
      if (current) setState({ path, result });
    });
    return () => {
      current = false;
    };
  }, [token, path, revision]);
  const result = state?.path === path ? state.result : undefined;
  const data = result?.ok ? result.data : undefined;
  const placeholder = !result ? (
    <Skeleton className="h-48 w-full" />
  ) : !result.ok ? (
    <AlertBanner tone="danger">
      {result.error.kind === "forbidden" ? t.denied : t.conflict}{" "}
      <button className={link} onClick={reload}>
        {t.retry}
      </button>
    </AlertBanner>
  ) : null;
  return { data, reload, placeholder, token, t };
}
/** Says that nothing was found. */
export function Empty({ children }: { children?: ReactNode }) {
  const t = useI18n().dict.reviewAdmin;
  return <p className={panel + " text-center text-ink-muted"}>{children ?? t.emptyResults}</p>;
}
