import { fill, isolate } from "@/shared/utils/session-format";
import { type Locale } from "@/shared/i18n/config";
import { plural } from "@/shared/i18n/format";
import { type Dictionary } from "@/shared/i18n/locale-data";
import { type ChildLessonReminder } from "@/features/child/hooks/use-child-lesson";

/** What the pet and the bell say of the lesson, without the child's name (Osama, 15/12). */
export function childLessonText(
  locale: Locale,
  t: Dictionary["childLesson"],
  { lesson, teacherName }: ChildLessonReminder,
) {
  const { booking, next, minutesLeft } = lesson;
  const teacher = teacherName ? isolate(teacherName) : undefined;
  let message = t.noLink;
  if (booking.hasMeetingLink) {
    if (minutesLeft > 0) message = teacher ? fill(t.withTeacher, { teacher }) : t.ready;
    else message = teacher ? fill(t.waiting, { teacher }) : t.waitingTeacher;
  }
  return {
    title: minutesLeft > 0 ? plural(locale, minutesLeft, t.startsIn) : t.now,
    message,
    ...(next.topic ? { topic: fill(t.today, { topic: isolate(next.topic) }) } : {}),
  };
}
