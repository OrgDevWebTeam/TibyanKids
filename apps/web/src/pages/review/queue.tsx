import { useState } from "react";
import { Link } from "react-router";
import { Dialog } from "@tibyan/ui";
import { apiRequest } from "@/lib/api/client";
import { type Kind, field, controls, Select, button, link } from "./controls";
import { useRecords, useFilters, Records, type Pager } from "./moderation-list";
type Row = {
  id: string;
  title: string;
  type: Kind;
  ageBand: string;
  submitter: string | null;
  submittedAt: string | null;
  assigned: string | null;
  unavailable: boolean;
};
export function Component() {
  return <Queue />;
}
export function Assignments() {
  return <Queue admin />;
}
export function Queue({ admin = false }: { admin?: boolean }) {
  const f = useFilters();
  const { data, t, locale, placeholder, reload } = useRecords<
    Pager & { ageBands: string[]; items: Row[] }
  >("?queue=true&" + f.query);
  const [item, select] = useState<Row>();
  const [saved, setSaved] = useState(false);
  return (
    <div className="grid min-w-0 gap-5">
      <h1 className="text-3xl font-bold">{admin ? t.assign : t.review}</h1>
      <div className={controls}>
        {f.search}
        <Select
          title={t.age}
          options={data?.ageBands ?? ["6-8", "9-11", "12-14"]}
          value={f.query.get("ageBand") ?? ""}
          change={(v) => f.change("ageBand", v)}
        />
        {f.order}
      </div>
      {f.chips}
      {placeholder}
      {saved && <p role="status">{t.saved}</p>}
      {data && (
        <Records data={data} active={f.active} change={f.change} empty={t.queueEmpty}>
          {data.items.map((row) => {
            const minutes = row.submittedAt
              ? Math.max(0, Math.floor((Date.now() - Date.parse(row.submittedAt)) / 60000))
              : null;
            return (
              <article key={row.id} className="flex flex-wrap items-center gap-4 py-5">
                <div className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]">
                  <h2 className="font-bold">{row.title}</h2>
                  <bdi className="text-xs text-ink-muted">{row.id}</bdi>
                  <p className="text-sm">
                    {t[row.type]} <bdi>{row.ageBand}</bdi>
                  </p>
                </div>
                <div className="text-sm">
                  <p>
                    {t.submitted} <bdi>{row.submitter ?? t.unavailable}</bdi>
                  </p>
                  <p>
                    {t.reviewer} <bdi>{row.assigned ?? t.unassigned}</bdi>
                  </p>
                  {row.unavailable && <strong className="text-danger">{t.away}</strong>}
                </div>
                <div className="text-sm text-ink-muted">
                  {t.waiting}{" "}
                  {minutes === null
                    ? t.unavailable
                    : new Intl.NumberFormat(locale, {
                        style: "unit",
                        unit: minutes < 60 ? "minute" : minutes < 1440 ? "hour" : "day",
                      }).format(
                        Math.floor(minutes / (minutes < 60 ? 1 : minutes < 1440 ? 60 : 1440)),
                      )}
                </div>
                {admin ? (
                  <button className={link} onClick={() => select(row)}>
                    {t.assign}
                  </button>
                ) : (
                  <Link
                    className={button}
                    to="detail"
                    state={{ id: row.id, filters: f.query.toString() }}
                  >
                    {t.preview}
                  </Link>
                )}
              </article>
            );
          })}
        </Records>
      )}
      {item && (
        <Assign
          item={item}
          close={() => select(undefined)}
          done={() => {
            select(undefined);
            setSaved(true);
            reload();
          }}
        />
      )}
    </div>
  );
}
function Assign({ item, close, done }: { item: Row; close: () => void; done: () => void }) {
  const { data, placeholder, t, token } = useRecords<{ reviewers: { id: string; name: string }[] }>(
    "/reviewers",
  );
  const [id, choose] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  async function save() {
    setBusy(true);
    const result = await apiRequest("/api/v1/content/" + item.id + "/reviewer", {
      token,
      method: "PATCH",
      body: { reviewerId: id },
    });
    if (result.ok) done();
    else {
      setBusy(false);
      setError(true);
    }
  }
  return (
    <Dialog
      open
      title={t.assign}
      closeLabel={t.cancel}
      onClose={close}
      actions={
        <button disabled={!id || busy} className={button} onClick={() => void save()}>
          {t.confirm}
        </button>
      }
    >
      <strong>{item.title}</strong>
      {placeholder}
      {data && (
        <label>
          {t.reviewer}
          <select className={field} value={id} onChange={(e) => choose(e.target.value)}>
            <option value="">{t.unassigned}</option>
            {data.reviewers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p role="alert">{t.conflict}</p>}
    </Dialog>
  );
}
