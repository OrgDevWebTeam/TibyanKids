import { useCallback, useState, useEffect, type ReactNode } from "react";
import { Skeleton, AlertBanner } from "@tibyan/ui";
import { apiRequest, type ApiResult } from "@/lib/api/client";
import { useI18n } from "@/i18n/locale-data";
import { useReview } from "./review-layout";
export const panel = "rounded-[20px] border border-line bg-surface p-5";
export const controls = "flex flex-wrap items-end gap-3";
export const field =
  "block w-full min-w-0 rounded-control border border-line bg-surface px-3 py-2 text-ink";
export const button =
  "rounded-control bg-primary px-4 py-2 font-bold text-white disabled:opacity-50";
export const link =
  "rounded-control px-2 py-2 font-bold text-primary underline disabled:opacity-50";
export type Domain = "faith" | "arabic" | "quran" | "character" | "future_skills";
export type Kind = "lesson" | "story" | "task" | "quran_task" | "activity";
export type Entry = { _id: string; code: string; name: { ar: string; en: string } };
// The content levels by name, as the API gives them (docs/contracts/child-level.md)
export const levels = ["beginner", "intermediate", "advanced"];
export function Select({
  title,
  value,
  options,
  change,
  required = false,
}: {
  title: string;
  value: string;
  options: string[];
  change: (v: string) => void;
  required?: boolean;
}) {
  const t = useI18n().dict.reviewAdmin;
  return (
    <label className="min-w-0 text-sm">
      {title}
      <select className={field} value={value} onChange={(e) => change(e.target.value)}>
        {!required && <option value="">{t.all}</option>}
        {options.map((o) => (
          <option key={o} value={o}>
            {t[o as keyof typeof t] ?? o}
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
export function Empty({ children }: { children?: ReactNode }) {
  const t = useI18n().dict.reviewAdmin;
  return <p className={panel + " text-center text-ink-muted"}>{children ?? t.emptyResults}</p>;
}
