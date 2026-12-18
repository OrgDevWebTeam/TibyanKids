import { Link } from "react-router";
import { useState } from "react";
import { Dialog, AlertBanner } from "@tibyan/ui";
import { apiRequest } from "@/lib/api/client";
import { useI18n } from "@/i18n/locale-data";
import { useReview } from "./review-layout";
import {
  useDayRefresh,
  useList,
  Select,
  Empty,
  field,
  panel,
  controls,
  button,
  link,
  type Domain,
  type Kind,
} from "./controls";
type Item = {
  id: string;
  title: string;
  description?: string;
  domain: Domain;
  type: Kind;
  level: string;
  ageBand: string;
  codes: string[];
  version: number;
  state: "ready" | "published" | "blocked";
  block: "unscheduled" | "future" | "approval" | "mapping" | null;
  publishDate?: string;
  publishedAt?: string;
  publisher?: string;
};
type Data = { refreshAfterMs: number; items: Item[]; today: string; timeZone: string };
export function PublishAction({
  item,
  done,
}: {
  item: Pick<Item, "id" | "title" | "publishDate">;
  done: () => void;
}) {
  const { token } = useReview();
  const t = useI18n().dict.reviewAdmin;
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState(false),
    [live, setLive] = useState(false);
  const canPublish = checked && live && !busy;
  function close() {
    if (!busy) {
      setOpen(false);
      setFailed(false);
      setChecked(false);
      setLive(false);
    }
  }
  async function publish() {
    if (!canPublish) return;
    setBusy(true);
    const r = await apiRequest("/api/v1/content/" + item.id + "/publish", {
      token,
      method: "PATCH",
    });
    setBusy(false);
    if (r.ok) {
      setOpen(false);
      done();
    } else setFailed(true);
  }
  return (
    <>
      <button className={link} onClick={() => setOpen(true)}>
        {t.publish}
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={t.publish + " · " + item.title}
        closeLabel={t.cancel}
        actions={
          <>
            <button className={link} onClick={close} disabled={busy}>
              {t.cancel}
            </button>
            <button className={button} onClick={() => void publish()} disabled={!canPublish}>
              {failed ? t.retry : t.publishNow}
            </button>
          </>
        }
      >
        <fieldset className="mb-4 grid gap-3" disabled={busy}>
          <legend className="mb-2 text-sm text-ink-muted">
            {t.schedule} <bdi>{item.publishDate}</bdi>
          </legend>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            {t.confirmVersion}
          </label>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary"
              checked={live}
              onChange={(e) => setLive(e.target.checked)}
            />
            {t.confirmLive}
          </label>
        </fieldset>
        {failed && <AlertBanner tone="danger">{t.publishError}</AlertBanner>}
        <p className="rounded-control bg-secondary p-4 text-on-secondary">{t.audit}</p>
      </Dialog>
    </>
  );
}
export function Queue() {
  const { data, t, reload, placeholder, token } = useList<Data>("publication-queue");
  useDayRefresh(data?.refreshAfterMs, reload);
  const { locale } = useI18n();
  const [state, setState] = useState(""),
    [type, setType] = useState(""),
    [message, setMessage] = useState("");
  const items = data?.items.filter(
    (i) => (!state || i.state === state) && (!type || i.type === type),
  );
  function done(text: string) {
    setMessage(text);
    reload();
  }
  return (
    <>
      <h1 className="text-3xl font-bold">{t.publish}</h1>
      <div className={controls}>
        <Select
          title={t.state}
          value={state}
          change={setState}
          options={["ready", "blocked", "published"]}
        />
        <Select
          title={t.type}
          value={type}
          change={setType}
          options={[...new Set(data?.items.map((i) => i.type))]}
        />
        <bdi className="ms-auto text-sm text-ink-muted">{data?.timeZone}</bdi>
      </div>
      {message && <p role="status">{message}</p>}
      {placeholder}
      {items?.length === 0 && <Empty />}
      {data &&
        items?.map((item) => (
          <article className={panel} key={item.id}>
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="text-lg font-bold">
                {item.state === "published" ? (
                  item.title
                ) : (
                  <Link
                    className="text-primary underline"
                    to="../queue/detail"
                    state={{ id: item.id }}
                  >
                    {item.title}
                  </Link>
                )}
              </h2>
              <strong className="rounded-full bg-secondary px-3 py-1 text-on-secondary">
                {t[item.state]}
              </strong>
            </div>
            <p className="my-2 text-ink-muted">
              {[
                t[item.type],
                t[item.domain],
                t[item.ageBand as keyof typeof t] ?? item.ageBand,
                t.level + " " + (t[item.level as keyof typeof t] ?? item.level),
                ...item.codes,
              ].join(" · ")}
            </p>
            <details>
              <summary className={link + " cursor-pointer"}>{t.itemDetails}</summary>
              <p>{item.description}</p>
              <p>
                {t.version} {item.version}
              </p>
            </details>
            {item.state === "published" ? (
              <p>
                {item.publisher}{" "}
                {item.publishedAt &&
                  new Date(item.publishedAt).toLocaleString(locale, { timeZone: data.timeZone })}
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                <Schedule
                  item={item}
                  today={data.today}
                  token={token}
                  done={() => done(t.saved)}
                  published={() => done(t.published + " · " + item.title)}
                />
              </div>
            )}
          </article>
        ))}
    </>
  );
}
function Schedule({
  item,
  today,
  published,
  token,
  done,
}: {
  item: Item;
  today: string;
  published: () => void;
  token: string;
  done: () => void;
}) {
  const t = useI18n().dict.reviewAdmin;
  const [date, setDate] = useState(item.publishDate ?? ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  async function save() {
    setBusy(true);
    const result = await apiRequest("/api/v1/content/" + item.id + "/publication-date", {
      token,
      method: "PATCH",
      body: { publishDate: date },
    });
    if (result.ok) done();
    else {
      setBusy(false);
      setError(true);
    }
  }
  return (
    <>
      <form
        className={controls}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="text-sm">
          {t.schedule}
          <input
            required
            className={field}
            type="date"
            value={date}
            min={today}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <button className={button} disabled={busy || !date || date === item.publishDate}>
          {t.save}
        </button>
        {error && <span role="alert">{t.conflict}</span>}
      </form>
      {busy || item.block || date !== (item.publishDate ?? "") ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-ink-muted">{item.block ? t[item.block] : t.saveFirst}</span>
          <button disabled className={button}>
            {t.publish}
          </button>
        </div>
      ) : (
        <PublishAction item={item} done={published} />
      )}
    </>
  );
}
