import { TextField } from "@tibyan/ui";
import { LEVELS, type Planet } from "@/features/content/utils/add-planet";
import { AGE_BANDS } from "@/features/content/utils/add-content";
import { ageLabel } from "@/features/content/utils/content-list";
import { BookOpenIcon, UsersIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { FieldNote, FormSelect } from "./form-parts";
import { ChoiceCard } from "./form-choices";
import { Sides } from "./form-languages";
import { CARD, CardHeading, type Props } from "./planet-form-look";

/** New and Edit planet content choose Faith or Manners in the details card. */
export type CategoryChoice = {
  value: Planet | null;
  onChange: (planet: Planet) => void;
  /** A saved lesson keeps its planet. */
  locked?: boolean;
};

/** The details card: the title in both languages, the category when asked, age band and level. */
export function PlanetDetails({
  form,
  set,
  shown,
  category,
}: Omit<Props, "planet"> & { category?: CategoryChoice }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  return (
    <section className={CARD} aria-labelledby="planet-details">
      <CardHeading
        id="planet-details"
        title={t.planetLesson.details}
        sub={t.planetLesson.detailsSub}
      />
      <Sides>
        {(lang) => (
          <TextField
            id={`planet-title-${lang}`}
            label={t.panels[lang].title}
            // New and Edit planet content give an example, as in the design
            placeholder={category ? t.panels[lang].planetTitleHint : undefined}
            value={lang === "en" ? form.title : form.arabicTitle}
            dir={lang === "ar" ? "rtl" : "ltr"}
            maxLength={200}
            onChange={(event) =>
              set(
                lang === "en" ? { title: event.target.value } : { arabicTitle: event.target.value },
              )
            }
            error={
              shown.includes(lang === "en" ? "title" : "arabicTitle")
                ? t.panels[lang].titleError
                : undefined
            }
            className="min-h-16!"
          />
        )}
      </Sides>
      {category && <Category {...category} error={shown.includes("category")} />}
      <div className="grid gap-4 md:grid-cols-2">
        <FormSelect
          label={t.age}
          value={form.age}
          options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
          onChange={(age) => set({ age })}
        />
        <FormSelect
          label={t.planetLesson.level}
          value={form.level}
          options={LEVELS.map((value) => ({
            value,
            label: dict.contentAdmin.content.levels[value],
          }))}
          onChange={(level) => set({ level })}
        />
      </div>
    </section>
  );
}

/** Ola's Category: Faith or Manners, as two radio cards. */
function Category({ value, onChange, locked = false, error }: CategoryChoice & { error: boolean }) {
  const { dict } = useI18n();
  const p = dict.contentAdmin.add.planetLesson;
  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={error ? "planet-category-error" : undefined}
    >
      <legend className="mb-2 leading-6 font-bold text-ink">{p.category.label}</legend>
      <div className="grid gap-4 md:grid-cols-2">
        <ChoiceCard
          name="planet-category"
          checked={value === "faith"}
          onChange={() => onChange("faith")}
          icon={<BookOpenIcon className="size-5" />}
          title={p.faith.title}
          hint={p.category.faithHint}
          disabled={locked}
        />
        <ChoiceCard
          name="planet-category"
          checked={value === "character"}
          onChange={() => onChange("character")}
          icon={<UsersIcon className="size-5" />}
          title={p.manners.title}
          hint={p.category.mannersHint}
          disabled={locked}
        />
      </div>
      {error && <FieldNote id="planet-category" error={p.category.error} />}
    </fieldset>
  );
}
