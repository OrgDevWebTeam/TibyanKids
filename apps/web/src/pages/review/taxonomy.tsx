import { useState } from "react";
import { Dialog } from "@tibyan/ui";
import { apiRequest } from "@/lib/api/client";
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
  type Kind,
} from "./controls";
type Rule = Entry & {
  domain: Domain;
  active: boolean;
  ageBands?: string[];
  levels?: string[];
  mapped: { id: string; title: string; ageBand: string; level: string; type: Kind }[];
};
type Data = { domains: Domain[]; ageBands: string[]; entries: Rule[] };
export function Taxonomy() {
  const { data, reload, t, placeholder, token } = useList<Data>("taxonomy");
  const { locale } = useI18n();
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const [domain, setDomain] = useState("");
  const [state, setState] = useState("");
  const [selected, setSelected] = useState<{ entry: Rule; toggle: boolean }>();
  const [saved, setSaved] = useState(false);
  const entries = data?.entries.filter(
    (c) =>
      (!type || c.mapped.some((m) => m.type === type)) &&
      (!domain || c.domain === domain) &&
      (!state || c.active === (state === "active")) &&
      [c.name.ar, c.name.en, c.code].some((text) =>
        text.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  return (
    <>
      <h1 className="text-3xl font-bold">{t.taxonomy}</h1>
      <div className={controls}>
        <label className="flex-1 text-sm">
          {t.search}
          <input
            type="search"
            className={field}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Select title={t.domain} options={data?.domains ?? []} value={domain} change={setDomain} />
        <Select
          title={t.type}
          options={[...new Set(data?.entries.flatMap((c) => c.mapped.map((m) => m.type)))]}
          value={type}
          change={setType}
        />
        <Select title={t.state} options={["active", "inactive"]} value={state} change={setState} />
      </div>
      {saved && <p role="status">{t.saved}</p>}
      {placeholder}
      {entries?.length === 0 && <Empty />}
      {entries?.map((entry) => (
        <article key={entry._id} className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">
              <bdi>{entry.name[locale]}</bdi>{" "}
              <span
                aria-hidden
                className="mx-1 inline-block size-1 rounded-full bg-ink-muted align-middle"
              />{" "}
              <bdi>{entry.name[locale === "en" ? "ar" : "en"]}</bdi>
            </h2>
            <span className="rounded-full bg-secondary px-3 py-1 text-on-secondary">
              {entry.active ? t.active : t.inactive}
            </span>
          </div>
          <p className="my-2 text-ink-muted">
            {entry.code}{" "}
            <span
              aria-hidden
              className="mx-1 inline-block size-1 rounded-full bg-ink-muted align-middle"
            />{" "}
            {t[entry.domain]}
          </p>
          <p>
            {t.bands}{" "}
            <bdi>
              {(entry.ageBands ?? data?.ageBands)
                ?.map((b) => t[b as keyof typeof t] ?? b)
                .join(", ")}
            </bdi>{" "}
            <span
              aria-hidden
              className="mx-1 inline-block size-1 rounded-full bg-ink-muted align-middle"
            />{" "}
            {t.levels} {(entry.levels ?? levels).map((n) => t[n as keyof typeof t] ?? n).join(", ")}
          </p>
          <div className="mt-3 flex flex-wrap items-start gap-2">
            <details className="me-auto">
              <summary className={link + " cursor-pointer"}>
                {t.mapped} {entry.mapped.length}
              </summary>
              {entry.mapped.map((m) => (
                <p key={m.id}>
                  {m.title}{" "}
                  <span
                    aria-hidden
                    className="mx-1 inline-block size-1 rounded-full bg-ink-muted align-middle"
                  />{" "}
                  {t[m.type]}{" "}
                  <span
                    aria-hidden
                    className="mx-1 inline-block size-1 rounded-full bg-ink-muted align-middle"
                  />{" "}
                  <bdi>{t[m.ageBand as keyof typeof t] ?? m.ageBand}</bdi>{" "}
                  <span
                    aria-hidden
                    className="mx-1 inline-block size-1 rounded-full bg-ink-muted align-middle"
                  />{" "}
                  {t.level} {t[m.level as keyof typeof t] ?? m.level}
                </p>
              ))}
            </details>
            <button className={link} onClick={() => setSelected({ entry, toggle: true })}>
              {entry.active ? t.deactivate : t.activate}
            </button>
            <button className={button} onClick={() => setSelected({ entry, toggle: false })}>
              {t.edit}
            </button>
          </div>
        </article>
      ))}
      {selected && data && (
        <Editor
          {...selected}
          data={data}
          token={token}
          close={() => setSelected(undefined)}
          done={() => {
            setSelected(undefined);
            setSaved(true);
            reload();
          }}
        />
      )}
    </>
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
  const [name, setName] = useState(entry.name);
  const [domain, setDomain] = useState<string>(entry.domain);
  const [bands, setBands] = useState(entry.ageBands ?? data.ageBands);
  const [allowed, setAllowed] = useState(entry.levels ?? levels);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [confirm, setConfirm] = useState(toggle);
  const invalid =
    !toggle &&
    (!bands.length ||
      !allowed.length ||
      !name.ar.trim() ||
      !name.en.trim() ||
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
        body: toggle
          ? { active: !entry.active }
          : { name, domain, ageBands: bands, levels: allowed },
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
          {(["en", "ar"] as const).map((lang) => (
            <label key={lang}>
              {lang === "en" ? t.enName : t.arName}
              <input
                dir={lang === "ar" ? "rtl" : "ltr"}
                maxLength={100}
                className={field}
                value={name[lang]}
                onChange={(e) => setName({ ...name, [lang]: e.target.value })}
              />
            </label>
          ))}
          <fieldset disabled={!!entry.mapped.length}>
            <Select
              title={t.domain}
              options={data.domains}
              value={domain}
              change={setDomain}
              required
            />
          </fieldset>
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
