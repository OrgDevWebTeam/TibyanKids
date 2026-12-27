import { TextField } from "@tibyan/ui";
import {
  AGE_BANDS,
  type MissionForm,
  COMPETENCIES,
  onPlanet,
  type TaskLink,
} from "@/features/content/utils/add-content";
import { LEVELS, ageLabel } from "@/features/content/utils/content-list";
import { useI18n } from "@/shared/i18n/locale-data";
import { FormSelect } from "./form-parts";
import { ToggleChips } from "./form-choices";
import { Sides } from "./form-languages";
import { CARD, CardHeading } from "./planet-form-look";
import { Competencies } from "./story-form";
import type { PlanetItem } from "@/features/content/utils/planet-order";

type MissionDetailsProps = {
  family: boolean;
  form: MissionForm;
  set: (patch: Partial<MissionForm>) => void;
  shown: readonly (
    "planet" | "title" | "date" | "arabicTitle" | "age" | "taskText" | "arabicTask"
  )[];
};

/** The mission's words, in both languages. */
export function MissionDetails({ family, form, set, shown }: MissionDetailsProps) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.add;
  const f = t.familyTask;
  return (
    <section className={CARD} aria-labelledby="mission-details">
      <CardHeading
        id="mission-details"
        title={family ? f.details : t.details}
        sub={family ? f.detailsSub : t.detailsSub}
      />
      <Sides>
        {(lang) => {
          const en = lang === "en";
          const p = t.panels[lang];
          const dir = en ? "ltr" : "rtl";
          return (
            <>
              <TextField
                id={`mission-title-${lang}`}
                label={p.missionTitle}
                value={en ? form.title : form.arabicTitle}
                dir={dir}
                maxLength={200}
                onChange={({ target }) =>
                  set(en ? { title: target.value } : { arabicTitle: target.value })
                }
                error={shown.includes(en ? "title" : "arabicTitle") ? p.titleError : undefined}
                className="min-h-16!"
              />
              <TextField
                id={`mission-task-${lang}`}
                label={family ? p.parentTask : p.task}
                value={en ? form.taskText : form.arabicTask}
                dir={dir}
                maxLength={500}
                onChange={({ target }) =>
                  set(en ? { taskText: target.value } : { arabicTask: target.value })
                }
                hint={family ? p.parentTaskHint : p.taskHint}
                error={
                  shown.includes(en ? "taskText" : "arabicTask")
                    ? family
                      ? p.parentTaskError
                      : p.taskError
                    : undefined
                }
                className="min-h-16!"
              />
            </>
          );
        }}
      </Sides>
    </section>
  );
}

type MissionPlanetProps = {
  planet: "quran" | "arabic" | "faith" | "character" | "future_skills" | null;
  set: (patch: Partial<MissionForm>) => void;
  form: MissionForm;
  shown: readonly (
    "planet" | "title" | "date" | "arabicTitle" | "age" | "taskText" | "arabicTask"
  )[];
};

/** The planet it belongs to. */
export function MissionPlanet({ planet, set, form, shown }: MissionPlanetProps) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.add;
  const { names } = dict.contentAdmin.planets;
  return (
    <section className={CARD} aria-labelledby="mission-planet">
      <CardHeading id="mission-planet" title={t.taskPlanet.title} sub={t.taskPlanet.sub} />
      <FormSelect
        label={t.taskPlanet.label}
        placeholder={t.taskPlanet.placeholder}
        value={planet}
        options={[
          ...COMPETENCIES.map((value) => ({ value, label: names[value] })),
          // Only a task linked to a story is on the Story planet
          ...(planet === "future_skills" ? [{ value: planet, label: names.story }] : []),
        ]}
        onChange={(value) => {
          if (value !== "future_skills") set(onPlanet(form, value));
        }}
        disabled={form.link !== null}
        hint={form.link ? t.taskPlanet.linkedHint : t.taskPlanet.hint}
        error={shown.includes("planet") ? t.taskPlanet.error : undefined}
      />
    </section>
  );
}

type MissionContentProps = {
  link: { value: string; items: Related[]; options: { value: string; label: string }[] };
  set: (patch: Partial<MissionForm>) => void;
  form: MissionForm;
};

/** The lesson or story it belongs to. */
export function MissionContent({ link, set, form }: MissionContentProps) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.add;
  return (
    <section className={CARD} aria-labelledby="mission-related">
      <CardHeading id="mission-related" title={t.related.title} sub={t.related.sub} />
      <FormSelect
        label={t.related.label}
        value={link.value}
        options={link.options}
        onChange={(value) => {
          const item = link.items.find((other) => other.value === value);
          if (!item) return;
          // A lesson opens only to its own age band, so its task goes to the same children
          set({
            link: item.link,
            ...(item.ages ? { ages: item.ages, level: item.level } : {}),
          });
        }}
        hint={form.link ? t.related.linkedHint : t.related.noneHint}
      />
    </section>
  );
}

type MissionWhoProps = {
  family: boolean;
  form: MissionForm;
  set: (patch: Partial<MissionForm>) => void;
  shown: readonly (
    "planet" | "title" | "date" | "arabicTitle" | "age" | "taskText" | "arabicTask"
  )[];
};

/** Who gets it: ages and level. */
export function MissionWho({ family, form, set, shown }: MissionWhoProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const f = t.familyTask;
  return (
    <section className={CARD} aria-labelledby="mission-who">
      <CardHeading id="mission-who" title={t.who.title} sub={family ? f.whoSub : t.who.sub} />
      <ToggleChips
        legend={t.age}
        all={t.who.all}
        options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
        chosen={form.ages}
        onChange={(ages) => set({ ages: AGE_BANDS.filter((band) => ages.includes(band)) })}
        disabled={form.link?.kind === "content"}
        hint={form.link?.kind === "content" ? t.who.linkedHint : undefined}
        error={shown.includes("age") ? t.who.error : undefined}
      />
      <FormSelect
        label={t.who.level}
        value={form.level ?? "all"}
        options={[
          { value: "all" as const, label: t.who.allLevels },
          ...LEVELS.map((value) => ({ value, label: dict.contentAdmin.content.levels[value] })),
        ]}
        onChange={(value) => set({ level: value === "all" ? null : value })}
        disabled={form.link?.kind === "content"}
        hint={
          form.link?.kind === "content"
            ? t.who.linkedLevelHint
            : family
              ? f.levelHint
              : t.who.levelHint
        }
      />
      {!family && (
        <Competencies
          chosen={form.competencies}
          // The planet it is on is always one of them
          onChange={(competencies) =>
            set({
              competencies: COMPETENCIES.filter(
                (item) => item === form.planet || competencies.includes(item),
              ),
            })
          }
        />
      )}
    </section>
  );
}

export type Related = {
  value: string;
  label: string;
  link: TaskLink | null;
  ages?: PlanetItem["ageBand"][];
  level?: PlanetItem["level"];
};
