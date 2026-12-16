import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useSession } from "@/lib/session/session-store";
import { apiRequest, type ApiResult } from "@/lib/api/client";
import { useI18n } from "@/i18n/locale-data";
import { controls, link, field, panel, Select } from "./controls";
const removeSuffix = " ×";
const divider = " / ";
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
    <Skeleton className="h-60 w-full" />
  ) : !r.ok ? (
    <AlertBanner tone="danger">
      {r.error.kind === "forbidden" ? t.denied : t.loadError}
      <button className={link} onClick={reload}>
        {t.retry}
      </button>
    </AlertBanner>
  ) : null;
  return { token, data: r?.ok ? r.data : null, t, locale, reload, placeholder };
}
export type Pager = { page: number; pages: number; total: number };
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
      {reports ? t.reportSearch : t.queueSearch}
      <input
        type="search"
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
    <div className={controls}>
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
      <button className={link} onClick={() => set({})}>
        {t.clear}
      </button>
    </div>
  ) : null;
  return { query, change, active: !!active.length, search, order, chips };
}
export function Records({
  data,
  active,
  change,
  empty,
  children,
}: {
  data: Pager;
  active: boolean;
  change: (k: string, v: string) => void;
  empty: string;
  children: ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  return (
    <section className={panel}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <strong aria-live="polite">
          {t.results} {data.total.toLocaleString(locale)}
        </strong>
        {data.pages > 1 && (
          <div>
            <button
              className={link}
              disabled={data.page <= 1}
              onClick={() => change("page", String(data.page - 1))}
            >
              {t.beforePage}
            </button>
            <bdi>{data.page + divider + data.pages}</bdi>
            <button
              className={link}
              disabled={data.page >= data.pages}
              onClick={() => change("page", String(data.page + 1))}
            >
              {t.afterPage}
            </button>
          </div>
        )}
      </div>
      {data.total ? (
        <div className="divide-y divide-line">{children}</div>
      ) : (
        <p className="py-12 text-center">{active ? t.emptyResults : empty}</p>
      )}
    </section>
  );
}
