import { useState } from "react";
import { Dialog, AlertBanner } from "@tibyan/ui";
import { apiRequest } from "@/shared/api/client";
import { useI18n } from "@/shared/i18n/locale-data";
import { formatDate } from "@/shared/i18n/format";
import { separator } from "./moderation-list";
import { useDayRefresh, useList, usePages, field, button, link, sub } from "./controls";
import { QueueFilters, QueueTable, type Item, type Data } from "./publish-table";

// Publish: every approved, published and declined piece of content, with why. Ready content that
// cannot go out yet says why (its day, its approval, its mappings); declined content gives the
// reviewer's reasons. Details opens the whole content.

/** The approved content: publish it or plan its day. */
export function Queue() {
  const { data, t, reload, placeholder, token } = useList<Data>("publication-queue");
  useDayRefresh(data?.refreshAfterMs, reload);
  const { locale } = useI18n();
  const [search, setSearch] = useState(""),
    [state, setState] = useState(""),
    [type, setType] = useState(""),
    [message, setMessage] = useState(""),
    [dating, setDating] = useState<Item>();
  const words = search.trim().toLowerCase();
  const items = data?.items.filter(
    (i) =>
      (!state || i.state === state) &&
      (!type || i.type === type) &&
      [i.title, i.code ?? "", i.author ?? ""].some((text) => text.toLowerCase().includes(words)),
  );
  const pages = usePages(items, [search, state, type].join("|"));
  function done(text: string) {
    setMessage(text);
    reload();
  }
  const day = (value: string) =>
    formatDate(locale, new Date(value + "T12:00:00Z"), {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  /** Why it is where it is: its day or what stops it, the reviewer's reasons, when it went live. */
  function why(item: Item) {
    if (item.state === "declined")
      return (
        <>
          <span className="block [overflow-wrap:anywhere]">
            {item.reasons.join(" · ") || t.noReason}
          </span>
          {item.declinedBy && (
            <span className={sub}>{t.declinedBy.replace("{name}", item.declinedBy)}</span>
          )}
        </>
      );
    if (item.state === "published")
      return (
        <>
          <span className="block">
            {item.publishedAt
              ? t.liveSince.replace(
                  "{date}",
                  formatDate(locale, new Date(item.publishedAt), {
                    day: "numeric",
                    month: "short",
                    timeZone: data?.timeZone,
                  }),
                )
              : t.published}
          </span>
          <span className={sub}>
            {[
              item.publisher && t.by.replace("{name}", item.publisher),
              !item.active && t.deactivated,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </>
      );
    return (
      <>
        <span className="block">{item.block ? t[item.block] : t.canPublish}</span>
        <span className={sub}>
          {item.publishDate ? t.publishesOn.replace("{date}", day(item.publishDate)) : t.noDay}
        </span>
      </>
    );
  }

  return (
    <>
      <header>
        <h1 className="text-3xl font-bold">{t.publish}</h1>
        <p className="text-sm text-ink-muted">
          {t.publishIntro}
          {separator}
          <bdi>{data?.timeZone}</bdi>
        </p>
      </header>
      <QueueFilters
        t={t}
        search={search}
        setSearch={setSearch}
        type={type}
        setType={setType}
        data={data}
        state={state}
        setState={setState}
      />
      {message && (
        <p role="status" className="rounded-control bg-secondary px-4 py-3 text-on-secondary">
          {message}
        </p>
      )}
      {placeholder}
      {data && (
        <QueueTable
          t={t}
          pages={pages}
          search={search}
          state={state}
          type={type}
          setSearch={setSearch}
          setState={setState}
          setType={setType}
          why={why}
          setDating={setDating}
          done={done}
        />
      )}
      {dating && data && (
        <Schedule
          item={dating}
          today={data.today}
          token={token}
          close={() => setDating(undefined)}
          done={() => {
            setDating(undefined);
            done(t.saved);
          }}
        />
      )}
    </>
  );
}

/** The day it may be published, in a dialog. */
function Schedule({
  item,
  today,
  token,
  close,
  done,
}: {
  item: Item;
  today: string;
  token: string;
  close: () => void;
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
    <Dialog
      open
      title={t.schedule + " · " + item.title}
      closeLabel={t.cancel}
      onClose={() => {
        if (!busy) close();
      }}
      actions={
        <>
          <button className={link} disabled={busy} onClick={close}>
            {t.cancel}
          </button>
          <button
            className={button}
            disabled={busy || !date || date === item.publishDate}
            onClick={() => void save()}
          >
            {t.save}
          </button>
        </>
      }
    >
      <label className="block text-sm font-bold">
        {t.schedule}
        <input
          required
          className={field + " mt-1"}
          type="date"
          value={date}
          min={today}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      {error && <AlertBanner tone="danger">{t.conflict}</AlertBanner>}
    </Dialog>
  );
}
