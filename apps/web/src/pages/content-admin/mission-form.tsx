import { TextField } from "@tibyan/ui";
import {
  AGE_BANDS,
  COMPETENCIES,
  type Missing,
  type MissionForm,
} from "@/features/content-admin/add-content";
import { ageLabel } from "@/features/content-admin/content-list";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { type CalendarDay } from "@/features/sessions/weekly-time";
import { useI18n } from "@/i18n/locale-data";
import { DateField, FormSelect, LanguageFrame, Switch, sidesFor } from "./form-parts";

// The Task form (tibyan v2, "content admin"): Mission details in both languages, Competency, age and
// planet, and Schedule. Add content (Task) and Edit mission (438-179819) show it.

/** Card: radius/2xl on the page's lavender, 24px inside. */
const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";
const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";

export function MissionCards({
  form,
  set,
  shown,
  today,
}: {
  form: MissionForm;
  set: (patch: Partial<MissionForm>) => void;
  shown: readonly Missing[];
  /** Days before it cannot be chosen. */
  today: CalendarDay;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const errorOf = (key: Missing, text: string) => (shown.includes(key) ? text : undefined);
  return (
    <>
      <section className={CARD} aria-labelledby="mission-details">
        <div className="flex flex-col gap-1">
          <h2 id="mission-details" className="text-xl leading-7 font-bold text-ink">
            {t.details}
          </h2>
          <p className={SUBTITLE}>{t.detailsSub}</p>
        </div>
        {/* English stays on the left in Arabic too, as in the design */}
        <div className="grid gap-4 md:grid-cols-2">
          {sidesFor(locale).map((lang) =>
            lang === "en" ? (
              <LanguagePanel
                key={lang}
                lang="en"
                title={form.title}
                task={form.taskText}
                onTitle={(title) => set({ title })}
                onTask={(taskText) => set({ taskText })}
                titleError={shown.includes("title")}
                taskError={shown.includes("taskText")}
              />
            ) : (
              <LanguagePanel
                key={lang}
                lang="ar"
                title={form.arabicTitle}
                task={form.arabicTask}
                onTitle={(arabicTitle) => set({ arabicTitle })}
                onTask={(arabicTask) => set({ arabicTask })}
                titleError={shown.includes("arabicTitle")}
                taskError={shown.includes("arabicTask")}
              />
            ),
          )}
        </div>
      </section>

      <section className={CARD} aria-labelledby="mission-placing">
        <h2 id="mission-placing" className="text-xl leading-7 font-bold text-ink">
          {t.placing}
        </h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 leading-6 font-bold text-ink">{t.competencies}</legend>
          <div className="flex flex-wrap gap-2">
            {COMPETENCIES.map((item) => {
              const on = form.competencies.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    set({
                      competencies: on
                        ? form.competencies.filter((other) => other !== item)
                        : [...form.competencies, item],
                    })
                  }
                  className={`min-h-14 rounded-full border-2 px-4 leading-6 font-bold ${FOCUS_RING} ${
                    on
                      ? "border-primary bg-secondary text-on-secondary"
                      : "border-control bg-surface text-ink hover:border-control-hover"
                  }`}
                >
                  {dict.contentAdmin.content.pillars[item]}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="grid gap-4 md:grid-cols-2">
          <FormSelect
            label={t.age}
            value={form.age}
            options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
            onChange={(age) => set({ age })}
            hint={t.ageHint}
          />
          <FormSelect
            label={t.planet}
            placeholder={t.planetPlaceholder}
            value={form.planet}
            options={COMPETENCIES.map((value) => ({
              value,
              label: dict.contentAdmin.content.pillars[value],
            }))}
            onChange={(planet) => set({ planet })}
            hint={t.planetHint}
            error={errorOf("planet", t.planetError)}
          />
        </div>
      </section>

      <section className={`${CARD} md:gap-6`} aria-labelledby="mission-schedule">
        <div className="flex flex-col gap-1">
          <h2 id="mission-schedule" className="text-xl leading-7 font-bold text-ink">
            {t.schedule}
          </h2>
          <p className={SUBTITLE}>{form.daily ? t.dailyOn : t.dailyOff}</p>
        </div>
        <Switch label={t.daily} checked={form.daily} onChange={(daily) => set({ daily })} />
        <DateField
          locale={locale}
          label={form.daily ? t.startDate : t.dayDate}
          value={form.date}
          today={today}
          onChange={(date) => set({ date })}
          hint={form.daily ? t.startHint : t.dayHint}
          error={errorOf("date", t.dateError)}
          labels={t}
        />
      </section>
    </>
  );
}

/**
 * One language of the mission (Aa English · ع العربية). Its labels are always in its own language,
 * whatever the app's language, as in the design; the Arabic one is written right to left.
 */
function LanguagePanel({
  lang,
  title,
  task,
  onTitle,
  onTask,
  titleError,
  taskError,
}: {
  lang: "en" | "ar";
  title: string;
  task: string;
  onTitle: (value: string) => void;
  onTask: (value: string) => void;
  titleError: boolean;
  taskError: boolean;
}) {
  const { dict } = useI18n();
  const p = dict.contentAdmin.add.panels[lang];
  const dir = lang === "ar" ? "rtl" : "ltr";
  return (
    <LanguageFrame lang={lang} labels={p}>
      <TextField
        id={`mission-title-${lang}`}
        label={p.missionTitle}
        value={title}
        dir={dir}
        maxLength={200}
        onChange={(event) => onTitle(event.target.value)}
        error={titleError ? p.titleError : undefined}
        className="min-h-16!"
      />
      <TextField
        id={`mission-task-${lang}`}
        label={p.task}
        value={task}
        dir={dir}
        maxLength={500}
        onChange={(event) => onTask(event.target.value)}
        hint={taskError ? undefined : p.taskHint}
        error={taskError ? p.taskError : undefined}
        className="min-h-16!"
      />
    </LanguageFrame>
  );
}
