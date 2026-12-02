import { Button } from "@tibyan/ui";
import { type Locale } from "@/i18n/config";
import { type Dictionary } from "@/i18n/locale-data";
import { type FamilyTeacher } from "./family-sessions";
import { TeacherInitials } from "./session-card";
import { fill, formatTime, shortDay } from "./session-format";
import { type DaySlot } from "./weekly-time";

type T = Dictionary["sessions"];

/** "Next free time: Thu 3 Dec, 6:00 PM", or that there is none this week. */
export function nextFreeText(t: T, locale: Locale, slot: DaySlot | undefined): string {
  return slot
    ? fill(t.book.nextFree, {
        day: shortDay(locale, slot.day),
        time: formatTime(locale, slot.start),
      })
    : t.book.noFreeTime;
}

type Props = {
  t: T;
  locale: Locale;
  teacher: FamilyTeacher;
  soonest?: DaySlot;
  onAbout: () => void;
  onBook: () => void;
};

/**
 * PD/Teacher card: radius/xl, border/subtle, 20px padding, 16px gap. The 64px initials and the
 * name (H5), then About and Book side by side. The API has no teacher details yet (experience,
 * city, subjects, nationality, ages), so the Meta line shows the next free time, which the list is
 * sorted by, and the subject tags and facts are left out.
 */
export function TeacherCard({ t, locale, teacher, soonest, onAbout, onBook }: Props) {
  const name = teacher.name ?? t.teacherFallback;
  return (
    <li className="flex flex-col gap-4 rounded-button border border-line bg-surface p-5">
      <div className="flex items-center gap-4">
        <TeacherInitials name={name} size="large" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-lg leading-6 font-bold text-ink">
            <bdi>{name}</bdi>
          </h3>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {nextFreeText(t, locale, soonest)}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" className="min-w-0 flex-1" onClick={onAbout}>
          {t.book.about}
        </Button>
        <Button className="min-w-0 flex-1" disabled={!soonest} onClick={onBook}>
          {t.book.book}
        </Button>
      </div>
    </li>
  );
}
