import {
  AGE_BANDS,
  type ContentRow,
  ageLabel,
  dayMonth,
  LEVELS,
  editedText,
  kindOf,
  levelsOf,
} from "@/features/content/utils/content-list";
import { planetOfRow } from "@/features/content/utils/planet-work";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

/** A task's day ("2026-12-03") as a date of that day where the reader is. */
function dayOf(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

/** "Wed, 3 Dec" and "الأربعاء، 3 ديسمبر". */
function weekdayMonth(locale: "en" | "ar", date: Date) {
  const weekday = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "ar", {
    weekday: locale === "en" ? "short" : "long",
  }).format(date);
  return `${weekday}${locale === "en" ? "," : "،"} ${dayMonth(locale, date)}`;
}

/** What the content admin's lists say about an item, in the page's language. */
export function useRowText(row: ContentRow) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.content;
  const m = dict.contentAdmin.tasks;
  const kind = kindOf(row);
  const place = row.type === "task" ? planetOfRow(row) : null;
  const more = (row.taskDates?.length ?? 0) - 1;
  const bands = row.ageBands?.length ? row.ageBands : [row.ageBand];
  const levels = levelsOf(row);
  const appears = row.story?.after
    ? m.afterStory
    : row.starter
      ? m.starter
      : row.taskDate
        ? row.daily
          ? m.daily.replace("{date}", dayMonth(locale, dayOf(row.taskDate)))
          : more > 0
            ? plural(locale, more, m.days).replace("{date}", dayMonth(locale, dayOf(row.taskDate)))
            : weekdayMonth(locale, dayOf(row.taskDate))
        : "—";
  return {
    kind: kind ? t.kinds[kind] : row.type,
    // A task without one is for every level; a story's own task goes with its story
    level:
      levels.length === LEVELS.length ||
      (levels.length === 0 && row.type === "task" && !row.story?.after)
        ? dict.contentAdmin.add.who.allLevels
        : levels.map((level) => t.levels[level]).join(", ") || "—",
    everyAge: bands.length === AGE_BANDS.length,
    age:
      bands.length === AGE_BANDS.length
        ? dict.contentAdmin.add.who.all
        : bands.map((band) => ageLabel(band, locale)).join(", "),
    edited: dayMonth(locale, new Date(row.updatedAt)),
    // Drafts: "Today, 11:05", "Yesterday" or "28 Nov"
    lastEdit: editedText(locale, row.updatedAt, dict.contentAdmin.drafts),
    // In review: when it was sent; content sent before that was saved shows its last edit
    submitted: editedText(locale, row.submittedAt ?? row.updatedAt, dict.contentAdmin.drafts),
    /** When children get a task. */
    appears,
    story: row.story?.title ? m.story.replace("{title}", row.story.title) : null,
    /** Only for a task: the planet the child does it on. */
    planet: place && dict.contentAdmin.planets.names[place],
  };
}
