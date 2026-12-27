import { type Dispatch, type SetStateAction, type ReactNode, useState } from "react";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { Link } from "react-router";
import { ageLabel, levelsOf } from "@/features/content/utils/content-list";
import { SearchIcon } from "@/shared/components/dashboard-icons";
import { Records } from "./moderation-list";
import {
  Select,
  field,
  button,
  chip,
  sub,
  rowButton,
  link,
  type Domain,
  type Kind,
} from "./controls";
import { Dialog, AlertBanner } from "@tibyan/ui";
import { apiRequest } from "@/shared/api/client";
import { useReview } from "@/features/review/pages/review-layout";

const STATES = ["ready", "published", "declined"] as const;

const PILL = {
  ready: "bg-blue-500/15 text-blue-800 dark:text-blue-200",
  published: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
  declined: "bg-red-500/15 text-red-800 dark:text-red-200",
};

type QueueFiltersProps = {
  t: Dictionary["reviewAdmin"];
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  type: string;
  setType: Dispatch<SetStateAction<string>>;
  data: Data | undefined;
  state: string;
  setState: Dispatch<SetStateAction<string>>;
};

/** The search and the filters. */
export function QueueFilters({
  t,
  search,
  setSearch,
  type,
  setType,
  data,
  state,
  setState,
}: QueueFiltersProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
      <label className="min-w-0 text-sm font-bold">
        {t.lookup}
        <span className="relative mt-1 block">
          <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            placeholder={t.publishSearch}
            className={field + " ps-9"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </span>
      </label>
      <Select
        title={t.type}
        value={type}
        change={setType}
        options={[...new Set(data?.items.map((i) => i.type))]}
        allLabel={t.allTypes}
      />
      <Select
        title={t.state}
        value={state}
        change={setState}
        options={[...STATES]}
        allLabel={t.allStatuses}
      />
    </div>
  );
}

type QueueTableProps = {
  t: Dictionary["reviewAdmin"];
  pages: {
    shown: Item[];
    pager: { page: number; pages: number; total: number };
    size: number;
    change: (_key: string, value: string) => void;
  };
  search: string;
  state: string;
  type: string;
  setSearch: Dispatch<SetStateAction<string>>;
  setState: Dispatch<SetStateAction<string>>;
  setType: Dispatch<SetStateAction<string>>;
  why: (item: Item) => ReactNode;
  setDating: Dispatch<SetStateAction<Item | undefined>>;
  done: (text: string) => void;
};

/** What is approved, live or sent back. */
export function QueueTable({
  t,
  pages,
  search,
  state,
  type,
  setSearch,
  setState,
  setType,
  why,
  setDating,
  done,
}: QueueTableProps) {
  const { locale } = useI18n();
  return (
    <Records
      headers={[t.contentLabel, t.type, t.domain, t.ageBandsLabel, t.level, t.state, t.why, ""]}
      data={pages.pager}
      size={pages.size}
      change={pages.change}
      active={!!(search || state || type)}
      clear={() => {
        setSearch("");
        setState("");
        setType("");
      }}
      empty={t.publishEmptyAll}
      hint={t.publishHint}
    >
      {pages.shown.map((item) => (
        <tr key={item.id}>
          <td className="max-w-64 [overflow-wrap:anywhere]">
            <bdi className="font-bold">{item.title}</bdi>
            <span className={sub}>
              {[item.code, item.author && t.by.replace("{name}", item.author)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </td>
          <td>
            <span className={chip}>{t[item.type]}</span>
          </td>
          <td>{item.domain ? t[item.domain] : t.familyTask}</td>
          <td className="whitespace-nowrap">
            <bdi>{item.ageBands.map((band) => ageLabel(band, locale)).join(", ")}</bdi>
          </td>
          <td>
            {levelsOf(item)
              .map((level) => t[level])
              .join(", ") || t.allLevels}
          </td>
          <td>
            <span
              className={
                "rounded-control px-2 py-1 text-xs font-bold whitespace-nowrap " + PILL[item.state]
              }
            >
              {t[item.state]}
            </span>
          </td>
          <td className="max-w-64 text-sm">{why(item)}</td>
          <td>
            <span className="flex flex-wrap justify-end gap-2">
              <Link
                className={rowButton}
                to="../queue/detail"
                state={{ id: item.id, from: "publish" }}
                aria-label={t.detailsOf.replace("{title}", item.title)}
              >
                {t.itemDetails}
              </Link>
              {item.state === "ready" && (
                <>
                  <button type="button" className={rowButton} onClick={() => setDating(item)}>
                    {t.changeDate}
                  </button>
                  {item.block ? (
                    <button type="button" disabled className={button}>
                      {t.publish}
                    </button>
                  ) : (
                    <PublishAction
                      item={item}
                      look={button}
                      done={() => done(t.published + " · " + item.title)}
                    />
                  )}
                </>
              )}
            </span>
          </td>
        </tr>
      ))}
    </Records>
  );
}

export type Item = {
  id: string;
  code: string | null;
  title: string;
  description?: string;
  /** None for a family task. */
  domain?: Domain;
  type: Kind;
  level: string;
  levels?: string[];
  ageBand: string;
  ageBands: string[];
  author: string | null;
  active: boolean;
  codes: string[];
  version: number;
  state: "ready" | "published" | "declined";
  block: "unscheduled" | "future" | "approval" | "mapping" | null;
  reasons: string[];
  declinedBy: string | null;
  declinedAt: string | null;
  publishDate?: string;
  publishedAt?: string;
  publisher?: string;
};

export type Data = { refreshAfterMs: number; items: Item[]; today: string; timeZone: string };

/** The button that publishes an item, or plans its day. */
export function PublishAction({
  item,
  done,
  look = link,
}: {
  item: Pick<Item, "id" | "title" | "publishDate">;
  done: () => void;
  /** The button's look: a link on the dashboard, a button in a table. */
  look?: string;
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
      <button className={look} onClick={() => setOpen(true)}>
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
            {item.publishDate ? (
              <>
                {t.schedule} <bdi>{item.publishDate}</bdi>
              </>
            ) : (
              t.noDay
            )}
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
