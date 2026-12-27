import { TextField } from "@tibyan/ui";
import { FAITH_SOURCES, MANNERS_PLACES } from "@/features/content/utils/add-planet";
import { useI18n } from "@/shared/i18n/locale-data";
import { FormSelect } from "./form-parts";
import { ChipChoice } from "./form-choices";
import { Sides } from "./form-languages";
import { CARD, CardHeading, type Props, missingKey } from "./planet-form-look";

// The Faith and Manners form of Add content (tibyan v2, "content admin" · Planet content): the
// details, the Faith or the Manners card and the challenges. The video card is apart
// (video-card.tsx); lesson-parts.tsx puts it between the card and the challenges, as in the design.

/** The Faith card (source, reference, what the child learns) or the Manners card. */
export function PlanetCard({ planet, form, set, shown }: Props) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.add;
  const words = (key: "learns" | "situation" | "goodManner", lang: "en" | "ar") => (
    <TextField
      id={`planet-${key}-${lang}`}
      label={t.panels[lang][key]}
      value={form[key][lang]}
      dir={lang === "ar" ? "rtl" : "ltr"}
      maxLength={500}
      onChange={(event) => set({ [key]: { ...form[key], [lang]: event.target.value } })}
      error={shown.includes(missingKey(key, lang)) ? t.panels[lang][`${key}Error`] : undefined}
      className="min-h-16!"
    />
  );

  if (planet === "faith") {
    const f = t.planetLesson.faith;
    return (
      <section className={CARD} aria-labelledby="planet-faith">
        <CardHeading id="planet-faith" title={f.title} sub={f.sub} />
        <div className="grid gap-4 md:grid-cols-2">
          <FormSelect
            label={f.source}
            placeholder={f.sourcePlaceholder}
            value={form.source}
            options={FAITH_SOURCES.map((value) => ({ value, label: f.sources[value] }))}
            onChange={(source) => set({ source })}
            error={shown.includes("source") ? f.sourceError : undefined}
          />
          <TextField
            id="planet-reference"
            label={f.reference}
            value={form.reference}
            maxLength={200}
            onChange={(event) => set({ reference: event.target.value })}
            error={shown.includes("reference") ? f.referenceError : undefined}
            className="min-h-16!"
          />
        </div>
        <Sides>{(lang) => words("learns", lang)}</Sides>
      </section>
    );
  }

  const m = t.planetLesson.manners;
  return (
    <section className={CARD} aria-labelledby="planet-manners">
      <CardHeading id="planet-manners" title={m.title} sub={m.sub} />
      <ChipChoice
        legend={m.place}
        name="manners-place"
        value={form.place}
        options={MANNERS_PLACES.map((value) => ({ value, label: m.places[value] }))}
        onChange={(place) => set({ place })}
        error={shown.includes("place") ? m.placeError : undefined}
      />
      <Sides>
        {(lang) => (
          <>
            {words("situation", lang)}
            {words("goodManner", lang)}
          </>
        )}
      </Sides>
    </section>
  );
}
