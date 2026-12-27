import { useState } from "react";
import { Dialog } from "@tibyan/ui";
import { apiRequest } from "@/shared/api/client";
import { useI18n } from "@/shared/i18n/locale-data";
import { ageLabel, levelsOf } from "@/features/content/utils/content-list";
import { button, link, levels, controls } from "./controls";
import type { Rule, Live, Data } from "./taxonomy-rules";

export function Editor({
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
export function TagsEditor({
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
