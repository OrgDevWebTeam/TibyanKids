import { useState } from "react";
import { Dialog } from "@tibyan/ui";
import { useI18n } from "@/i18n/locale-data";
import {
  useList,
  Select,
  Empty,
  field,
  panel,
  controls,
  button,
  link,
  levels,
  type Domain,
  type Entry,
} from "./controls";
const keys = ["independent", "reminder", "not_observed"] as const;
const colors = ["#6841ed", "#139380", "#e29036"];
type Mission = {
  id: string;
  title: string;
  domain: Domain;
  level: string;
  codes: string[];
  total: number;
  outcomes: Record<(typeof keys)[number], { count: number; percent: number | null }>;
};
type Data = { items: Mission[]; domains: Domain[]; options: Entry[]; timeZone: string };
const initial = {
  q: "",
  from: "",
  to: "",
  domain: "",
  competency: "",
  level: "",
  sort: "total",
  order: "desc",
};
export function Statistics() {
  const [filters, setFilters] = useState(initial);
  const [query, setQuery] = useState("");
  const [selected, select] = useState<Mission>();
  const { data, t, placeholder } = useList<Data>("mission-statistics" + query);
  const { locale } = useI18n();
  const invalid = !!filters.to && filters.from > filters.to;
  const change = (key: keyof typeof initial) => (value: string) =>
    setFilters((f) => ({ ...f, [key]: value }));
  return (
    <>
      <h1 className="text-3xl font-bold">{t.stats}</h1>
      <form
        className={panel + " " + controls}
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid)
            setQuery(
              "?" + new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString(),
            );
        }}
      >
        <label className="min-w-52 flex-1 text-sm">
          {t.mission}
          <input
            type="search"
            className={field}
            maxLength={150}
            value={filters.q}
            onChange={(e) => change("q")(e.target.value)}
          />
        </label>
        {(["from", "to"] as const).map((k) => (
          <label key={k} className="text-sm">
            {t[k]}
            <input
              type="date"
              className={field}
              value={filters[k]}
              onChange={(e) => change(k)(e.target.value)}
            />
          </label>
        ))}
        <label className="min-w-0 text-sm">
          {t.competency}
          <select
            className={field}
            value={filters.competency}
            onChange={(e) => change("competency")(e.target.value)}
          >
            <option value="">{t.all}</option>
            {data?.options.map((c) => (
              <option key={c._id} value={c._id}>
                {c.code} {c.name[locale]}
              </option>
            ))}
          </select>
        </label>
        <Select
          title={t.domain}
          options={data?.domains ?? []}
          value={filters.domain}
          change={change("domain")}
        />
        <Select title={t.level} options={levels} value={filters.level} change={change("level")} />
        <Select
          required
          title={t.sort}
          options={["total", ...keys]}
          value={filters.sort}
          change={change("sort")}
        />
        <Select
          required
          title={t.direction}
          options={["asc", "desc"]}
          value={filters.order}
          change={change("order")}
        />
        <button className={button} disabled={invalid}>
          {t.apply}
        </button>
        {invalid && <span role="alert">{t.filterError}</span>}
        <bdi>{data?.timeZone}</bdi>
      </form>
      {placeholder}
      {data?.items.length === 0 && <Empty />}
      {data?.items.map((m) => (
        <article className={panel} key={m.id}>
          <div className="flex flex-wrap items-center justify-between">
            <h2 className="text-lg font-bold">{m.title}</h2>
            <button className={link} onClick={() => select(m)}>
              {t.itemDetails}
            </button>
          </div>
          <p className="mb-4 text-sm text-ink-muted">
            {[
              m.id,
              t[m.domain],
              t.level + " " + (t[m.level as keyof typeof t] ?? m.level),
              ...m.codes,
            ].join(" · ")}
          </p>
          <Results item={m} />
        </article>
      ))}
      {selected && (
        <Dialog open onClose={() => select(undefined)} title={selected.title} closeLabel={t.cancel}>
          <Results item={selected} charts />
        </Dialog>
      )}
    </>
  );
}
export function Results({ item, charts = false }: { item: Mission; charts?: boolean }) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  if (!item.total) return <p>{t.noAnswers}</p>;
  const values = keys.map((k) => item.outcomes[k].percent ?? 0);
  const first = values[0] ?? 0;
  const second = first + (values[1] ?? 0);
  return (
    <>
      <p className="font-bold">
        {t.total} {item.total.toLocaleString(locale)}
      </p>
      {charts && (
        <div aria-hidden className="my-6 flex flex-wrap items-center justify-around gap-4">
          <div
            className="grid size-36 place-items-center rounded-full"
            style={{
              background:
                "conic-gradient(" +
                colors[0] +
                " 0 " +
                first +
                "%," +
                colors[1] +
                " " +
                first +
                "% " +
                second +
                "%," +
                colors[2] +
                " " +
                second +
                "% 100%)",
            }}
          >
            <span className="grid size-24 place-items-center rounded-full bg-surface text-2xl font-bold">
              {item.total}
            </span>
          </div>
          <div className="flex h-36 items-end gap-3 border-b border-line">
            {keys.map((k, i) => (
              <div
                key={k}
                className="w-9 rounded-t-lg"
                style={{ height: values[i] + "%", backgroundColor: colors[i] }}
              />
            ))}
          </div>
        </div>
      )}
      <dl className={"mt-3 grid gap-3 " + (charts ? "" : "md:grid-cols-3")}>
        {keys.map((k, i) => (
          <div className="rounded-control bg-background p-3" key={k}>
            <dt className="flex items-center gap-2 text-sm">
              <span className="size-3 rounded-full" style={{ backgroundColor: colors[i] }} />
              {t[k]}
            </dt>
            <dd className="font-bold">
              {item.outcomes[k].count.toLocaleString(locale)}{" "}
              <span className="ms-2 text-ink-muted">
                {((values[i] ?? 0) / 100).toLocaleString(locale, {
                  style: "percent",
                  maximumFractionDigits: 1,
                })}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
