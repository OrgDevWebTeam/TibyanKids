import { TextField } from "@tibyan/ui";
import { useEffect, useState } from "react";
import {
  AGE_BANDS,
  MOST_DAYS,
  type LinkPlanet,
  type Missing,
  type MissionForm,
  type TaskLink,
  COMPETENCIES,
  onPlanet,
  planetOf,
} from "@/features/content/utils/add-content";
import { LEVELS, ageLabel, bandsOf, levelsOf } from "@/features/content/utils/content-list";
import { type PlanetItem, type Planets, listPlanets } from "@/features/content/utils/planet-order";
import { CalendarIcon, SproutIcon } from "@/shared/components/dashboard-icons";
import { type CalendarDay } from "@/shared/utils/weekly-time";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { FormSelect } from "./form-parts";
import { ChoiceCard, ToggleChips } from "./form-choices";
import { DaysField } from "./form-dates";
import { Sides } from "./form-languages";
import { CARD, CardHeading } from "./planet-form-look";
import { Competencies } from "./story-form";

// The Task form (Mohammad, 2026-12-21; no design from Ola for this version): what the child does,
// how it is completed, who gets it on which planet and when. A family task (2026-12-25) is only
// something suggested to the parents, so its form has no planet and nothing completes it. Add content
// (Task and Family task) and Edit task show it.

type Props = {
  form: MissionForm;
  set: (patch: Partial<MissionForm>) => void;
  shown: readonly Missing[];
};

export function MissionCards({
  form,
  set,
  shown,
  today,
}: Props & {
  /** Days before it cannot be chosen. */
  today: CalendarDay;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const w = t.when;
  const link = useRelated(form.link);
  const { names } = dict.contentAdmin.planets;
  const planet = planetOf(form);
  const family = planet === "family";
  const f = t.familyTask;
  return (
    <>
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

      {!family && (
        <>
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
        </>
      )}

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

      <section className={CARD} aria-labelledby="mission-schedule">
        <CardHeading id="mission-schedule" title={w.title} sub={family ? f.whenSub : w.sub} />
        <div
          role="radiogroup"
          aria-labelledby="mission-schedule"
          className="grid gap-4 md:grid-cols-2"
        >
          <ChoiceCard
            name="mission-when"
            checked={!form.starter}
            onChange={() => set({ starter: false })}
            icon={<CalendarIcon className="size-5" />}
            title={w.days}
            hint={w.daysHint}
          />
          <ChoiceCard
            name="mission-when"
            checked={form.starter}
            onChange={() => set({ starter: true })}
            icon={<SproutIcon className="size-5" />}
            title={w.starter}
            hint={w.starterHint}
          />
        </div>
        {!form.starter && (
          <DaysField
            locale={locale}
            label={w.chosen}
            values={form.dates}
            most={MOST_DAYS}
            today={today}
            onChange={(dates) => set({ dates })}
            hint={w.chosenHint}
            error={shown.includes("date") ? t.dateError : undefined}
            labels={{ ...t, ...w }}
          />
        )}
      </section>
    </>
  );
}

/** What each planet's published content is linked as; a story's planet is Future skills. */
const LISTED: readonly [keyof Planets & ("faith" | "character" | "story"), LinkPlanet][] = [
  ["faith", "faith"],
  ["character", "character"],
  ["story", "future_skills"],
];

type Related = {
  value: string;
  label: string;
  link: TaskLink | null;
  ages?: PlanetItem["ageBand"][];
  level?: PlanetItem["level"];
};

const valueOf = (link: TaskLink | null) =>
  !link ? "none" : link.kind === "content" ? link.id : link.kind;

/** The list of what a task can be completed by: nothing, the day's own lesson, or published content. */
function useRelated(chosen: TaskLink | null) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add.related;
  const { levels } = dict.contentAdmin.content;
  const { names } = dict.contentAdmin.planets;
  const [planets, setPlanets] = useState<Planets | null>(null);

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    void listPlanets(session.token).then((result) => {
      if (live && result.ok) setPlanets(result.data);
    });
    return () => {
      live = false;
    };
  }, []);

  const items: Related[] = [
    { value: "none", label: t.none, link: null },
    { value: "quran", label: t.quran, link: { kind: "quran" } },
    { value: "arabic", label: t.arabic, link: { kind: "arabic" } },
    ...LISTED.flatMap(([listed, planet]) =>
      (planets?.[listed] ?? [])
        .filter(({ playable }) => playable)
        .map((item) => ({
          value: item.id,
          label: [
            names[listed],
            (locale === "ar" && item.title.ar) || item.title.en,
            bandsOf(item)
              .map((band) => ageLabel(band, locale))
              .join(", "),
            levelsOf(item)
              .map((level) => levels[level])
              .join(", "),
          ]
            .filter(Boolean)
            .join(" · "),
          link: { kind: "content", id: item.id, planet } as const,
          ages: bandsOf(item),
          // A task has one level or every one; a linked one goes by its content's levels anyway
          level: levelsOf(item).length === 1 ? item.level : null,
        })),
    ),
  ];
  const value = valueOf(chosen);
  // Its content is not in the list: still loading, or not published any more
  if (!items.some((item) => item.value === value)) {
    items.push({ value, label: planets ? t.gone : t.loading, link: chosen });
  }
  return { value, items, options: items.map(({ value, label }) => ({ value, label })) };
}
