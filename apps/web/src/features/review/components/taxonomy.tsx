import { useState } from "react";
import { Dialog } from "@tibyan/ui";
import { apiRequest } from "@/shared/api/client";
import { useI18n } from "@/shared/i18n/locale-data";
import { formatNumber } from "@/shared/i18n/format";
import { ageLabel, levelsOf } from "@/features/content/utils/content-list";
import { CheckIcon, CloseIcon, PencilIcon, SearchIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { Records } from "./moderation-list";
import {
  useList,
  usePages,
  Select,
  field,
  panel,
  button,
  link,
  levels,
  chip,
  sub,
  controls,
  type Domain,
  type Entry,
  type Kind,
} from "./controls";

// Taxonomy: every piece of live content with its tags, and its switch. Deactivated content stays
// published but no child gets it (PATCH /content/:id/visibility). Beside the list, the mapping rules
// of the chosen content's competency: which age bands and levels may carry it.

type Rule = Entry & {
  domain: Domain;
  active: boolean;
  ageBands?: string[];
  levels?: string[];
  mapped: { id: string; title: string; ageBand: string; level: string; type: Kind }[];
};
type Live = {
  id: string;
  code: string | null;
  title: { en: string; ar: string | null };
  type: Kind;
  domain: Domain | null;
  ageBands: string[];
  level: string | null;
  active: boolean;
  used: number;
  competencies: string[];
};
type Data = { domains: Domain[]; ageBands: string[]; entries: Rule[]; content: Live[] };

export function Taxonomy() {
  const { data, reload, t, placeholder, token } = useList<Data>("taxonomy");
  const { locale } = useI18n();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [state, setState] = useState("");
  const [chosen, choose] = useState<string>();
  const [editing, setEditing] = useState<Rule>();
  const [tagging, setTagging] = useState<Live>();
  const [turning, setTurning] = useState<Live>();
  const [message, setMessage] = useState("");
  const words = search.trim().toLowerCase();
  const titleOf = (item: Live) =>
    locale === "ar" ? (item.title.ar ?? item.title.en) : item.title.en;
  const rows = data?.content.filter(
    (item) =>
      (!type || item.type === type) &&
      (!state || item.active === (state === "active")) &&
      [item.title.en, item.title.ar ?? "", item.code ?? ""].some((text) =>
        text.toLowerCase().includes(words),
      ),
  );
  const pages = usePages(rows, [search, type, state].join("|"));
  const selected = data?.content.find((item) => item.id === chosen) ?? pages.shown[0];
  const rule = data?.entries.find((entry) => selected?.competencies.includes(entry._id));

  async function turn(item: Live, active: boolean) {
    const result = await apiRequest("/api/v1/content/" + item.id + "/visibility", {
      token,
      method: "PATCH",
      body: { active },
    });
    setTurning(undefined);
    setMessage(
      result.ok
        ? (active ? t.activated : t.deactivatedNotice).replace("{title}", titleOf(item))
        : t.conflict,
    );
    reload();
  }

  return (
    <>
      <header>
        <h1 className="text-3xl font-bold">{t.taxonomy}</h1>
        <p className="text-sm text-ink-muted">{t.taxonomyIntro}</p>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 gap-4">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <label className="min-w-0 text-sm font-bold">
              {t.lookup}
              <span className="relative mt-1 block">
                <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  placeholder={t.nameOrCode}
                  className={field + " ps-9"}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </span>
            </label>
            <Select
              title={t.type}
              options={[...new Set(data?.content.map((item) => item.type))]}
              value={type}
              change={setType}
              allLabel={t.allTypes}
            />
            <Select
              title={t.state}
              options={["active", "deactivated"]}
              value={state}
              change={setState}
              allLabel={t.allStatuses}
            />
          </div>
          {message && (
            <p role="status" className="rounded-control bg-secondary px-4 py-3 text-on-secondary">
              {message}
            </p>
          )}
          {placeholder}
          {data && (
            <Records
              headers={[
                t.contentLabel,
                t.type,
                t.domain,
                t.ageBandsLabel,
                t.levelsLabel,
                t.state,
                "",
              ]}
              data={pages.pager}
              size={pages.size}
              change={pages.change}
              active={!!(search || type || state)}
              clear={() => {
                setSearch("");
                setType("");
                setState("");
              }}
              empty={t.liveEmpty}
              hint={t.liveHint}
            >
              {pages.shown.map((item) => (
                <tr
                  key={item.id}
                  aria-selected={item.id === selected?.id}
                  onClick={() => choose(item.id)}
                  className={
                    "cursor-pointer aria-selected:bg-secondary/60 " +
                    (item.active ? "" : "text-ink-muted")
                  }
                >
                  <td className="max-w-72 [overflow-wrap:anywhere]">
                    <bdi className="font-bold">{titleOf(item)}</bdi>
                    <span className={sub}>
                      {[item.code, t.usedBy.replace("{count}", formatNumber(locale, item.used))]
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
                    <span className="flex items-center gap-3">
                      <Toggle
                        on={item.active}
                        label={t.showFor.replace("{title}", titleOf(item))}
                        onChange={(on) => (on ? void turn(item, true) : setTurning(item))}
                      />
                      <span className="font-bold">{item.active ? t.active : t.deactivated}</span>
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label={t.editTags.replace("{title}", titleOf(item))}
                      title={t.editTags.replace("{title}", titleOf(item))}
                      onClick={(event) => {
                        event.stopPropagation();
                        choose(item.id);
                        setTagging(item);
                      }}
                      className={
                        "grid size-10 place-items-center rounded-control text-ink-muted hover:bg-secondary hover:text-primary disabled:opacity-30 " +
                        FOCUS_RING
                      }
                    >
                      <PencilIcon className="size-5" />
                    </button>
                  </td>
                </tr>
              ))}
            </Records>
          )}
        </div>
        {data && selected && (
          <MappingRules
            rule={rule}
            ageBands={data.ageBands}
            title={titleOf(selected)}
            onEdit={rule ? () => setEditing(rule) : undefined}
          />
        )}
      </div>
      {turning && (
        <Dialog
          open
          title={t.deactivateTitle.replace("{title}", titleOf(turning))}
          closeLabel={t.cancel}
          onClose={() => setTurning(undefined)}
          actions={
            <>
              <button className={link} onClick={() => setTurning(undefined)}>
                {t.cancel}
              </button>
              <button className={button} onClick={() => void turn(turning, false)}>
                {t.deactivate}
              </button>
            </>
          }
        >
          <p>{t.deactivateBody}</p>
        </Dialog>
      )}
      {tagging && data && (
        <TagsEditor
          item={tagging}
          title={titleOf(tagging)}
          rules={data.entries.filter((entry) => tagging.competencies.includes(entry._id))}
          ageBands={data.ageBands}
          token={token}
          close={() => setTagging(undefined)}
          done={() => {
            setMessage(t.tagsSaved.replace("{title}", titleOf(tagging)));
            setTagging(undefined);
            reload();
          }}
        />
      )}
      {editing && data && (
        <Editor
          entry={editing}
          toggle={false}
          data={data}
          token={token}
          close={() => setEditing(undefined)}
          done={() => {
            setEditing(undefined);
            setMessage(t.saved);
            reload();
          }}
        />
      )}
    </>
  );
}

/** An on and off switch with no label of its own: the row says what it is. */
export function Toggle({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onChange(!on);
      }}
      className={
        "relative h-7 w-12 shrink-0 rounded-full " +
        (on ? "bg-primary" : "bg-control") +
        " " +
        FOCUS_RING
      }
    >
      <span
        aria-hidden="true"
        className={
          "absolute top-1 size-5 rounded-full bg-surface motion-safe:transition-[inset-inline-start] " +
          (on ? "start-6" : "start-1")
        }
      />
    </button>
  );
}

/** Which age bands and levels the chosen content's competency allows: the tags the editor checks. */
function MappingRules({
  rule,
  ageBands,
  title,
  onEdit,
}: {
  rule: Rule | undefined;
  ageBands: string[];
  title: string;
  onEdit?: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const [open, setOpen] = useState(false);
  return (
    <aside className={panel + " grid gap-4"} aria-labelledby="mapping-rules">
      <div>
        <h2 id="mapping-rules" className="text-xl font-bold">
          {t.rules}
        </h2>
        <p className="text-sm text-ink-muted">
          <bdi>{rule ? `${rule.name[locale]} · ${rule.code} · ${t[rule.domain]}` : title}</bdi>
        </p>
      </div>
      {rule ? (
        <>
          <table className="w-full text-center text-sm">
            <thead>
              <tr>
                <th className="py-1 text-start font-medium text-ink-muted">{t.age}</th>
                {levels.map((level, i) => (
                  <th
                    key={level}
                    className="py-1 font-medium text-ink-muted"
                    title={t[level as keyof typeof t]}
                  >
                    {t.levelShort.replace("{n}", formatNumber(locale, i + 1))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ageBands.map((band) => (
                <tr key={band}>
                  <th className="py-1 text-start font-bold">
                    <bdi>{ageLabel(band, locale)}</bdi>
                  </th>
                  {levels.map((level) => {
                    const allowed =
                      (rule.ageBands ?? ageBands).includes(band) &&
                      (rule.levels ?? levels).includes(level);
                    const Icon = allowed ? CheckIcon : CloseIcon;
                    return (
                      <td key={level} className="p-1">
                        <span
                          className={
                            "mx-auto grid size-8 place-items-center rounded-md " +
                            (allowed
                              ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                              : "bg-background text-ink-muted")
                          }
                        >
                          <Icon className="size-4" />
                          <span className="sr-only">{allowed ? t.allowed : t.notAllowed}</span>
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-sm text-ink-muted">{t.rulesNote}</p>
          <p className="rounded-control bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-800 dark:text-emerald-200">
            {t.mappedIn.replace("{count}", formatNumber(locale, rule.mapped.length))}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={link}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {t.viewMapped}
            </button>
            {onEdit && (
              <button type="button" className={link + " ms-auto"} onClick={onEdit}>
                {t.edit}
              </button>
            )}
          </div>
          {open && (
            <ul className="grid gap-1 text-sm">
              {rule.mapped.map((m) => (
                <li key={m.id}>
                  <bdi className="font-bold">{m.title}</bdi>
                  <span className={sub}>
                    {[
                      t[m.type],
                      ageLabel(m.ageBand, locale),
                      m.level ? t[m.level as keyof typeof t] : t.allLevels,
                    ].join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="text-sm text-ink-muted">{t.noRules}</p>
      )}
    </aside>
  );
}

function Editor({
  entry,
  toggle,
  data,
  token,
  close,
  done,
}: {
  entry: Rule;
  toggle: boolean;
  data: Data;
  token: string;
  close: () => void;
  done: () => void;
}) {
  const t = useI18n().dict.reviewAdmin;
  const [bands, setBands] = useState(entry.ageBands ?? data.ageBands);
  const [allowed, setAllowed] = useState(entry.levels ?? levels);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [confirm, setConfirm] = useState(toggle);
  const invalid =
    !toggle &&
    (!bands.length ||
      !allowed.length ||
      entry.mapped.some((m) => !bands.includes(m.ageBand) || !allowed.includes(m.level)));
  async function save() {
    if (!confirm) {
      setConfirm(true);
      return;
    }
    setBusy(true);
    const result = await apiRequest(
      "/api/v1/curriculum/competencies/" + entry._id + (toggle ? "/status" : ""),
      {
        token,
        method: "PATCH",
        body: toggle ? { active: !entry.active } : { ageBands: bands, levels: allowed },
      },
    );
    if (result.ok) done();
    else {
      setBusy(false);
      setError(true);
      setConfirm(toggle);
    }
  }
  return (
    <Dialog
      open
      title={(toggle ? (entry.active ? t.deactivate : t.activate) : t.edit) + " · " + entry.code}
      closeLabel={t.cancel}
      onClose={() => {
        if (!busy) close();
      }}
      actions={
        <>
          <button className={link} disabled={busy} onClick={close}>
            {t.cancel}
          </button>
          <button className={button} disabled={invalid || busy} onClick={() => void save()}>
            {confirm ? t.confirm : t.save}
          </button>
        </>
      }
    >
      {toggle ? (
        <p>
          {entry.name.en}{" "}
          <span
            aria-hidden
            className="mx-1 inline-block size-1 rounded-full bg-ink-muted align-middle"
          />{" "}
          {entry.name.ar}
        </p>
      ) : (
        <fieldset disabled={confirm} className="grid gap-4">
          {/* The reviewer changes which age bands and levels may carry it, not its names or planet */}
          <fieldset className={controls}>
            <legend>{t.bands}</legend>
            {data.ageBands.map((b) => (
              <label key={b}>
                <input
                  type="checkbox"
                  checked={bands.includes(b)}
                  onChange={(e) =>
                    setBands(e.target.checked ? [...bands, b] : bands.filter((x) => x !== b))
                  }
                />{" "}
                <bdi>{t[b as keyof typeof t] ?? b}</bdi>
              </label>
            ))}
          </fieldset>
          <fieldset className={controls}>
            <legend>{t.levels}</legend>
            {levels.map((n) => (
              <label key={n}>
                <input
                  type="checkbox"
                  checked={allowed.includes(n)}
                  onChange={(e) =>
                    setAllowed(e.target.checked ? [...allowed, n] : allowed.filter((x) => x !== n))
                  }
                />{" "}
                {t[n as keyof typeof t] ?? n}
              </label>
            ))}
          </fieldset>
        </fieldset>
      )}
      {invalid && <p role="alert">{t.invalid}</p>}
      {error && <p role="alert">{t.conflict}</p>}
    </Dialog>
  );
}

/**
 * Taxonomy's pen (Mohammad, 2026-12-26): a published piece's age band and level, nothing else. Its
 * competencies decide which ones it may have. A task or a story can have several age bands, a story
 * several levels, and a task no level.
 */
function TagsEditor({
  item,
  title,
  rules,
  ageBands,
  token,
  close,
  done,
}: {
  item: Live;
  title: string;
  rules: Rule[];
  ageBands: string[];
  token: string;
  close: () => void;
  done: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const allowedBands = ageBands.filter((band) =>
    rules.every((rule) => !rule.ageBands?.length || rule.ageBands.includes(band)),
  );
  const allowedLevels = levels.filter((level) =>
    rules.every((rule) => !rule.levels?.length || rule.levels.includes(level)),
  );
  const manyBands = item.type === "task" || item.type === "story";
  const manyLevels = item.type === "story";
  const hasLevel = item.type !== "task";
  const [bands, setBands] = useState(item.ageBands);
  const [chosen, setChosen] = useState<string[]>(hasLevel ? levelsOf(item) : []);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const valid =
    bands.length > 0 &&
    bands.every((band) => allowedBands.includes(band)) &&
    (!hasLevel || (chosen.length > 0 && chosen.every((level) => allowedLevels.includes(level))));
  const pick = (list: string[], value: string, on: boolean, many: boolean) =>
    many ? (on ? [...list, value] : list.filter((x) => x !== value)) : [value];
  async function save() {
    setBusy(true);
    setFailed(false);
    const result = await apiRequest("/api/v1/content/" + item.id + "/tags", {
      token,
      method: "PATCH",
      body: { ageBands: bands, levels: chosen },
    });
    setBusy(false);
    if (result.ok) done();
    else setFailed(true);
  }
  return (
    <Dialog
      open
      title={t.tagsTitle + " · " + title}
      closeLabel={t.cancel}
      onClose={() => {
        if (!busy) close();
      }}
      actions={
        <>
          <button className={link} disabled={busy} onClick={close}>
            {t.cancel}
          </button>
          <button className={button} disabled={!valid || busy} onClick={() => void save()}>
            {failed ? t.retry : t.save}
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-ink-muted">{t.tagsHint}</p>
      <fieldset disabled={busy} className="grid gap-4">
        <fieldset className={controls}>
          <legend>{t.ageBandsLabel}</legend>
          {allowedBands.map((band) => (
            <label key={band}>
              <input
                type={manyBands ? "checkbox" : "radio"}
                name="tags-band"
                checked={bands.includes(band)}
                onChange={(e) => setBands(pick(bands, band, e.target.checked, manyBands))}
              />{" "}
              <bdi>{ageLabel(band, locale)}</bdi>
            </label>
          ))}
        </fieldset>
        {hasLevel && (
          <fieldset className={controls}>
            <legend>{t.levelsLabel}</legend>
            {allowedLevels.map((level) => (
              <label key={level}>
                <input
                  type={manyLevels ? "checkbox" : "radio"}
                  name="tags-level"
                  checked={chosen.includes(level)}
                  onChange={(e) => setChosen(pick(chosen, level, e.target.checked, manyLevels))}
                />{" "}
                {t[level as keyof typeof t] ?? level}
              </label>
            ))}
          </fieldset>
        )}
      </fieldset>
      {failed && <p role="alert">{t.conflict}</p>}
    </Dialog>
  );
}
