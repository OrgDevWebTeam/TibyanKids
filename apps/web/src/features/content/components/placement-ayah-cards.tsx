import { AlertBanner, TextField } from "@tibyan/ui";
import { useId } from "react";
import type { ReferenceAyah } from "@/features/content/api/placement-items-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { FieldNote, noteOf } from "./form-parts";
import { CARD } from "./planet-form-look";
import { fill } from "./placement-look";
import { SELECT, type Props } from "./placement-field-props";

/** An ayah's place, as text. */
const ayahKey = (ayah: Pick<ReferenceAyah, "surah" | "ayah">) => `${ayah.surah}:${ayah.ayah}`;

/** A circle question's ayah, chosen from the reference ayat, and its words to take an answer from. */
export function AyahCard({ form, change, errors, ayat }: Props) {
  const { dict, locale } = useI18n();
  const e = dict.placementAdmin.editor;
  const id = useId();
  const chosen = ayat?.find((ayah) => ayahKey(ayah) === form.ayah);
  const others = chosen?.usedBy.filter((use) => use.code !== form.code) ?? [];
  const surahs = [...new Set((ayat ?? []).map(({ surah }) => surah))];

  /** The word becomes the right choice: the one marked right, else the first empty one. */
  function takeWord(word: string) {
    let at = form.choices.findIndex(({ id: choice }) => choice === form.answer);
    if (at < 0)
      at = Math.max(
        0,
        form.choices.findIndex(({ ar }) => !ar.trim()),
      );
    const choices = form.choices.map((choice, i) =>
      i === at ? { ...choice, ar: word, en: form.sameChoices ? word : choice.en || word } : choice,
    );
    change({ choices, answer: choices[at]?.id ?? "" });
  }

  return (
    <section className={CARD}>
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="leading-6 font-bold text-ink">
          {e.ayah}
        </label>
        <select
          id={id}
          value={form.ayah}
          aria-invalid={errors.ayah ? true : undefined}
          aria-describedby={noteOf(id, errors.ayah)}
          onChange={(event) => change({ ayah: event.target.value })}
          className={`${SELECT} ${errors.ayah ? "border-danger" : "border-control"}`}
        >
          <option value="">{e.chooseAyah}</option>
          {surahs.map((surah) => {
            const inSurah = (ayat ?? []).filter((ayah) => ayah.surah === surah);
            return (
              <optgroup key={surah} label={inSurah[0]?.surahName[locale]}>
                {inSurah.map((ayah) => (
                  <option key={ayahKey(ayah)} value={ayahKey(ayah)}>
                    {[ayah.surahName[locale], ayahKey(ayah)].join(" ")}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        <FieldNote id={id} error={errors.ayah} />
      </div>
      {chosen && (
        <>
          {!!others.length && (
            <AlertBanner tone="warning">
              {fill(locale, e.usedBy, { codes: others.map(({ code }) => code).join(", ") })}
            </AlertBanner>
          )}
          <p className="text-sm font-medium text-ink-muted">{e.ayahWords}</p>
          <div
            dir="rtl"
            lang="ar"
            className="flex flex-wrap gap-2 rounded-control bg-background p-3"
          >
            {chosen.words.map((word) => (
              <button
                key={word.position}
                type="button"
                aria-label={fill(locale, e.useWord, { word: word.text })}
                onClick={() => takeWord(word.text)}
                className={`min-h-11 rounded-control border-2 border-control bg-surface px-3 font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-xl text-ink hover:border-control-hover ${FOCUS_RING}`}
              >
                {word.text}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** A passage: a surah, its ayat that follow each other, the words with a qalqala, and the phase. */
export function PassageCard({ form, change, errors, ayat }: Props) {
  const { dict, locale } = useI18n();
  const e = dict.placementAdmin.editor;
  const id = useId();
  const surahs = [...new Map((ayat ?? []).map((ayah) => [ayah.surah, ayah.surahName])).entries()];
  const inSurah = (ayat ?? []).filter((ayah) => ayah.surah === form.surah);
  // The words of the ayat read, and those already chosen, as they were written
  const words = [
    ...new Set([
      ...inSurah
        .filter((ayah) => form.ayat.includes(ayah.ayah))
        .flatMap((ayah) => ayah.words.map(({ text }) => text)),
      ...form.qalqala,
    ]),
  ];
  const others = inSurah
    .filter((ayah) => form.ayat.includes(ayah.ayah))
    .flatMap((ayah) => ayah.usedBy.filter((use) => use.code !== form.code).map(({ code }) => code));
  const toggle = <T,>(list: readonly T[], value: T) =>
    list.includes(value) ? list.filter((one) => one !== value) : [...list, value];

  return (
    <section className={CARD}>
      <div className="flex flex-col gap-2">
        <label htmlFor={id + "-surah"} className="leading-6 font-bold text-ink">
          {e.surah}
        </label>
        <select
          id={id + "-surah"}
          value={form.surah ?? ""}
          aria-invalid={errors.surah ? true : undefined}
          aria-describedby={noteOf(id + "-surah", errors.surah)}
          // Another surah: its ayat and words are chosen again
          onChange={(event) =>
            change({ surah: Number(event.target.value) || null, ayat: [], qalqala: [] })
          }
          className={`${SELECT} ${errors.surah ? "border-danger" : "border-control"}`}
        >
          <option value="">{e.chooseSurah}</option>
          {surahs.map(([surah, name]) => (
            <option key={surah} value={surah}>
              {[name[locale], surah].join(" · ")}
            </option>
          ))}
        </select>
        <FieldNote id={id + "-surah"} error={errors.surah} />
      </div>

      {form.surah && (
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={noteOf(id + "-ayat", errors.ayat, e.ayatHint)}
        >
          <legend className="mb-2 leading-6 font-bold text-ink">{e.ayat}</legend>
          {inSurah.map((ayah) => (
            <label
              key={ayah.ayah}
              className="flex cursor-pointer items-start gap-3 rounded-control p-2 hover:bg-surface-muted"
            >
              <input
                type="checkbox"
                checked={form.ayat.includes(ayah.ayah)}
                onChange={() =>
                  change({ ayat: toggle(form.ayat, ayah.ayah).sort((a, b) => a - b) })
                }
                className="mt-1.5 size-5 shrink-0 accent-primary"
              />
              <span className="font-bold text-ink">{ayah.ayah}</span>
              <span
                dir="rtl"
                lang="ar"
                className="font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-lg text-ink"
              >
                {ayah.text}
              </span>
            </label>
          ))}
          <FieldNote id={id + "-ayat"} hint={e.ayatHint} error={errors.ayat} />
          {!!others.length && (
            <AlertBanner tone="warning">
              {fill(locale, e.usedBy, { codes: [...new Set(others)].join(", ") })}
            </AlertBanner>
          )}
        </fieldset>
      )}

      {!!words.length && (
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={noteOf(id + "-qalqala", errors.qalqala, e.qalqalaHint)}
        >
          <legend className="mb-2 leading-6 font-bold text-ink">{e.qalqala}</legend>
          <div dir="rtl" lang="ar" className="flex flex-wrap gap-2">
            {words.map((word) => {
              const on = form.qalqala.includes(word);
              return (
                <button
                  key={word}
                  type="button"
                  aria-pressed={on}
                  onClick={() => change({ qalqala: toggle(form.qalqala, word) })}
                  className={`min-h-11 rounded-full border-2 px-4 font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-lg ${FOCUS_RING} ${
                    on
                      ? "border-primary bg-secondary text-on-secondary"
                      : "border-control bg-surface text-ink"
                  }`}
                >
                  {word}
                </button>
              );
            })}
          </div>
          <FieldNote id={id + "-qalqala"} hint={e.qalqalaHint} error={errors.qalqala} />
        </fieldset>
      )}

      <TextField
        id={id + "-phase"}
        label={e.phase}
        error={errors.phase}
        type="number"
        min={1}
        dir="ltr"
        value={String(form.phase)}
        onChange={(event) => change({ phase: Number(event.target.value) })}
        className="max-w-32"
      />
    </section>
  );
}
