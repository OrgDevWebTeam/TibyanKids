import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { ResizableTable } from "@/shared/components/resizable-table";
import { useSession } from "@/shared/session/session-store";
import { apiRequest, type ApiResult } from "@/shared/api/client";
import { useI18n } from "@/shared/i18n/locale-data";
import { InboxIcon, ArrowBackIcon } from "@/shared/components/dashboard-icons";
import { button, controls, link, field, panel, Select } from "./controls";
const divider = " / ";
export const separator = " · ";
const removeSuffix = " ×";

/** Reads records again when asked. */
export function useRecords<T>(path: string) {
  const session = useSession();
  const token = session.status === "signed-in" ? session.token : "";
  const [revision, update] = useState(0);
  const [current, setCurrent] = useState<{ path: string; result: ApiResult<T> }>();
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  function reload() {
    setCurrent(undefined);
    update((v) => v + 1);
  }
  useEffect(() => {
    let live = true;
    void apiRequest<T>("/api/v1/content" + path, { token }).then((result) => {
      if (live) setCurrent({ path, result });
    });
    return () => {
      live = false;
    };
  }, [path, token, revision]);
  const r = current?.path === path ? current.result : undefined;
  const placeholder = !r ? (
    <div className={panel + " space-y-6"}>
      <Skeleton className="h-12 w-full" />
      {[1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} className="h-5 w-3/4" />
      ))}
    </div>
  ) : !r.ok ? (
    <AlertBanner tone="danger">
      {r.error.kind === "forbidden" ? t.denied : t.loadError}
      <p>{t.retryHelp}</p>
      <button className={link} onClick={reload}>
        {t.retry}
      </button>
    </AlertBanner>
  ) : null;
  return { token, data: r?.ok ? r.data : null, t, locale, reload, placeholder };
}
export type Pager = { page: number; pages: number; total: number };
/** The filters, kept with the page. */
export function useFilters(reports = false) {
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(state?.filters ?? "");
  function set(filters: URLSearchParams | Record<string, string>, options?: { replace: boolean }) {
    void navigate(pathname, {
      ...options,
      state: { filters: new URLSearchParams(filters).toString() },
    });
  }
  const sort = reports ? "newest" : "oldest";
  const keys = reports
    ? ["q", "sort", "from", "to", "status", "reporterRole", "contentId", "page"]
    : ["q", "sort", "ageBand", "page"];
  const query = new URLSearchParams();
  for (const k of keys) {
    const v = params.get(k);
    if (v) query.set(k, v);
  }
  const active = keys.filter(
    (k) => k !== "page" && query.has(k) && !(k === "sort" && query.get(k) === sort),
  );
  function change(k: string, v: string) {
    const next = new URLSearchParams(query);
    next.delete("page");
    if (v) next.set(k, v);
    else next.delete(k);
    set(next, { replace: k === "q" });
  }
  const t = useI18n().dict.reviewAdmin;
  const search = (
    <label className="min-w-52 flex-1 text-sm">
      {t.lookup}
      <input
        type="search"
        placeholder={reports ? t.reportSearch : t.queueSearch}
        maxLength={200}
        className={field}
        value={query.get("q") ?? ""}
        onChange={(e) => change("q", e.target.value)}
      />
    </label>
  );
  const order = (
    <Select
      required
      title={t.sort}
      options={["oldest", "newest"]}
      value={query.get("sort") ?? sort}
      change={(v) => change("sort", v)}
    />
  );
  const chips = active.length ? (
    <div className={controls + " border-t border-line pt-3 text-xs"}>
      <strong>
        {t.filters}
        {separator}
        {active.length}
      </strong>
      {active.map((k) => {
        const v = query.get(k) ?? "";
        return (
          <button
            className="max-w-full truncate rounded-full bg-secondary px-4 py-2 text-on-secondary"
            key={k}
            onClick={() => change(k, "")}
          >
            {(k === "contentId"
              ? t.linked
              : k === "q"
                ? v
                : Object.hasOwn(t, v)
                  ? t[v as keyof typeof t]
                  : v) + removeSuffix}
          </button>
        );
      })}
      <button className={link + " ms-auto"} onClick={() => set({})}>
        {t.clear}
      </button>
    </div>
  ) : null;
  return { clear: () => set({}), query, change, active: !!active.length, search, order, chips };
}
/** The table of the records, with its pages. */
export function Records({
  data,
  active,
  change,
  empty,
  headers = [],
  clear,
  hint,
  size = pageSize,
  children,
}: {
  /** Rows on a page. */
  size?: number;
  data: Pager;
  active: boolean;
  change: (k: string, v: string) => void;
  empty: string;
  headers?: string[];
  clear?: () => void;
  hint?: string;
  children: ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const first = (data.page - 1) * size + 1;
  if (!data.total)
    return (
      <section className={panel + " grid justify-items-center gap-4 py-12 text-center"}>
        <span className="rounded-full bg-secondary p-4 text-primary">
          <InboxIcon className="size-8" />
        </span>
        <h2 className="text-xl font-bold">{active ? t.emptyResults : empty}</h2>
        {active ? (
          <button className={button} onClick={clear}>
            {t.clear}
          </button>
        ) : (
          <p>{hint}</p>
        )}
      </section>
    );
  return (
    <section className="min-w-0 overflow-hidden rounded-[20px] bg-surface text-sm">
      <ResizableTable
        name={"moderation-" + headers.length}
        className="w-full min-w-[570px] text-start [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle [&_th]:px-4 [&_th]:py-3 [&_th]:text-start"
      >
        <thead className="bg-secondary/50 text-xs">
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </ResizableTable>
      <footer className="flex items-center gap-2 p-4">
        <span aria-live="polite" className="me-auto text-xs">
          {t.results}{" "}
          <bdi>
            {[first, Math.min(data.page * size, data.total)]
              .map((n) => n.toLocaleString(locale))
              .join("–") +
              divider +
              data.total.toLocaleString(locale)}
          </bdi>
        </span>
        {[-1, 1].map((step) => (
          <button
            key={step}
            aria-label={step < 0 ? t.beforePage : t.afterPage}
            className="rounded-full bg-secondary p-3 text-primary disabled:opacity-40"
            disabled={step < 0 ? data.page <= 1 : data.page >= data.pages}
            onClick={() => change("page", String(data.page + step))}
          >
            <ArrowBackIcon
              className={"size-5 " + (step < 0 ? "rtl:rotate-180" : "ltr:rotate-180")}
            />
          </button>
        ))}
      </footer>
    </section>
  );
}
export const pageSize = 5;
