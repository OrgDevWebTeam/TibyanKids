import { useEffect, useState } from "react";
import {
  MOST_DAYS,
  type LinkPlanet,
  type Missing,
  type MissionForm,
  type TaskLink,
  planetOf,
} from "@/features/content/utils/add-content";
import { ageLabel, bandsOf, levelsOf } from "@/features/content/utils/content-list";
import { type Planets, listPlanets } from "@/features/content/utils/planet-order";
import { CalendarIcon, SproutIcon } from "@/shared/components/dashboard-icons";
import type { CalendarDay } from "@/shared/utils/weekly-time";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { ChoiceCard } from "./form-choices";
import { DaysField } from "./form-dates";
import { CARD, CardHeading } from "./planet-form-look";
import {
  MissionDetails,
  MissionPlanet,
  MissionContent,
  MissionWho,
  type Related,
} from "./mission-sections";

// The Task form (Mohammad, 2026-12-21; no design from Ola for this version): what the child does,
// how it is completed, who gets it on which planet and when. A family task (2026-12-25) is only
// something suggested to the parents, so its form has no planet and nothing completes it. Add content
// (Task and Family task) and Edit task show it.

type Props = {
  form: MissionForm;
  set: (patch: Partial<MissionForm>) => void;
  shown: readonly Missing[];
};

/** The fields of a family task. */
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
  const planet = planetOf(form);
  const family = planet === "family";
  const f = t.familyTask;
  return (
    <>
      <MissionDetails family={family} form={form} set={set} shown={shown} />

      {!family && (
        <>
          <MissionPlanet planet={planet} set={set} form={form} shown={shown} />

          <MissionContent link={link} set={set} form={form} />
        </>
      )}

      <MissionWho family={family} form={form} set={set} shown={shown} />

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

/** The link as the value of its field. */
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
