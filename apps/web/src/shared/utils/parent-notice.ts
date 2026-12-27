import { type Locale } from "@/shared/i18n/config";
import { formatDate } from "@/shared/i18n/format";
import { type Dictionary } from "@/shared/i18n/locale-data";
import { type DailySummary, type ParentNotification } from "@/shared/api/notifications-api";

// A notice as the parent reads it (Figma "Parent Dashboard", section 13, "PD/Notification item"):
// the title is what happened, after the child's name (Osama, 15/12), and the details go under it.
// The API's `title` is one sentence with everything in it, so the words come from here, by type.

const DAY = /\d{4}-\d{2}-\d{2}/g;

/** "6 Dec" and "6 ديسمبر", for the YYYY-MM-DD days the API writes in its titles. */
function shortDay(locale: Locale, day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return locale === "en"
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
        date,
      )
    : formatDate(locale, date, { day: "numeric", month: "long", timeZone: "UTC" });
}

/** The API's sentence without the child's name before it: "Layla: the teacher…", "The teacher…". */
function withoutName(sentence: string, childName: string): string {
  const start = `${childName}: `;
  if (!sentence.startsWith(start)) return sentence;
  const rest = sentence.slice(start.length);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** What the notice says below its title. */
function details(
  item: ParentNotification,
  childName: string,
  locale: Locale,
  t: Dictionary["notifications"],
  summary?: DailySummary,
): string | undefined {
  const [from, to] = item.title.en.match(DAY) ?? [];
  switch (item.type) {
    case "daily_summary": {
      const day = summary?.date ?? from;
      if (summary) {
        return [shortDay(locale, summary.date), ...summary.lines.map((line) => line[locale])].join(
          " · ",
        );
      }
      return day
        ? t.details.dailySummaryOn.replace("{date}", shortDay(locale, day))
        : t.dailySummary;
    }
    case "weekly_insight":
      return from && to
        ? t.details.weeklyInsightOf
            .replace("{from}", shortDay(locale, from))
            .replace("{to}", shortDay(locale, to))
        : t.weeklyInsight;
    case "quran_session_incomplete":
      return t.quranIncomplete;
    case "lesson_starting":
      return t.details.lessonStarting;
    case "lesson_accepted":
    case "lesson_cancelled":
      // Which lesson, or which group session, is only in the API's sentence.
      return withoutName(item.title[locale], childName);
    default:
      return undefined;
  }
}

/** The title and the details of a notice about a child, or undefined for a type without words. */
export function parentNotice(
  item: ParentNotification,
  childName: string,
  locale: Locale,
  t: Dictionary["notifications"],
  summary?: DailySummary,
): { title: string; details?: string } | undefined {
  const titles: Partial<Record<ParentNotification["type"], string>> = t.actions;
  const title = titles[item.type];
  if (!title) return undefined;
  const text = details(item, childName, locale, t, summary);
  return {
    // A function, so a "$" in a name stays as it is.
    title: title.replace("{name}", () => childName),
    ...(text ? { details: text } : {}),
  };
}
