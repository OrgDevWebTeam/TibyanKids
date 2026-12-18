import { useState } from "react";
import { Link } from "react-router";
import { Dialog } from "@tibyan/ui";
import { apiRequest } from "@/lib/api/client";
import { type Kind, field, panel, Select, button, link } from "./controls";
import {
  separator,
  pageSize,
  useRecords,
  useFilters,
  Records,
  type Pager,
} from "./moderation-list";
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
  >("?queue=true&limit=" + pageSize + "&" + f.query);
  const [item, select] = useState<Row>();
  const [saved, setSaved] = useState(false);
  return (
    <div className="grid min-w-0 gap-5">
      <header className="grid grid-cols-[2fr_1fr] items-end gap-3">
        <div>
          <h1 className="text-3xl font-bold">{admin ? t.assign : t.review}</h1>
          <p className="text-sm text-ink-muted">
            {t.awaiting}
            {separator}
            {data?.total ?? "—"}
          </p>
        </div>
        {f.order}
      </header>
      <div className={panel + " grid gap-4"}>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          {f.search}
          <Select
            title={t.age}
            options={data?.ageBands ?? ["6-8", "9-11", "12-14"]}
            value={f.query.get("ageBand") ?? ""}
            change={(v) => f.change("ageBand", v)}
          />
        </div>
        {f.chips}
      </div>
      {data?.items.some((r) => r.unavailable) && (
        <p className="rounded-control border border-orange-400 p-3">{t.away}</p>
      )}
      {placeholder}
      {saved && <p role="status">{t.saved}</p>}
      {data && (
        <Records
          headers={[t.item, t.type, t.submitted, t.waiting, admin ? t.assign : t.reviewAction]}
          clear={f.clear}
          hint={t.reviewHint}
          data={data}
          active={f.active}
          change={f.change}
          empty={t.queueEmpty}
        >
          {data.items.map((row) => {
            const minutes = row.submittedAt
              ? Math.max(0, Math.floor((Date.now() - Date.parse(row.submittedAt)) / 60000))
              : null;
            return (
              <tr key={row.id} className={row.unavailable ? "bg-secondary/50" : ""}>
                <td className="max-w-64 [overflow-wrap:anywhere]">
                  <h2 className="font-bold">{row.title}</h2>
                  <bdi className="text-xs text-ink-muted">{row.id}</bdi>
                </td>
                <td>{t[row.type]}</td>
                <td>
                  {row.submitter ?? t.unavailable}
                  {admin && (
                    <p>
                      {t.reviewer}
                      {separator}
                      {row.assigned ?? t.unassigned}
                    </p>
                  )}
                  {row.unavailable && <strong className="block text-danger">{t.away}</strong>}
                </td>
                <td>
                  {minutes === null
                    ? t.unavailable
                    : minutes < 1440
                      ? t.dayToday
                      : new Intl.NumberFormat(locale, { style: "unit", unit: "day" }).format(
                          Math.floor(minutes / 1440),
                        )}
                </td>
                <td>
                  {admin ? (
                    <button className={link} onClick={() => select(row)}>
                      {t.assign}
                    </button>
                  ) : (
                    <Link
                      className={link}
                      to="detail"
                      state={{ id: row.id, filters: f.query.toString() }}
                    >
                      {t.reviewAction}
                    </Link>
                  )}
                </td>
              </tr>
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
