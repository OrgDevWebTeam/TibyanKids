import { Button } from "@tibyan/ui";
import { type Locale } from "@/i18n/config";
import { plural } from "@/i18n/format";
import { type Dictionary } from "@/i18n/locale-data";
import { nationalityName } from "@/i18n/nationality";
import { type FamilyTeacher } from "./family-sessions";
import { TeacherInitials } from "./session-card";
import { fill, formatTime, shortDay } from "./session-format";
import { GlobeIcon } from "./session-icons";
import { SubjectTag } from "./subject-tag";
import { type FreeTime } from "./weekly-time";

type T = Dictionary["sessions"];

/** "Next free time: Thu 3 Dec, 6:00 PM", or that there is none this week. */
export function nextFreeText(t: T, locale: Locale, slot: FreeTime | undefined): string {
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
  soonest?: FreeTime;
  onAbout: () => void;
  onBook: () => void;
};

/**
 * PD/Teacher card: radius/xl, border/subtle, 20px padding, 16px gap. The 64px initials and the
 * name (H5) with the years of experience and the subject tags, the nationality, then About and Book
 * side by side. The API has no city and no ages, so those are left out. The Meta line shows the next
 * free time instead when the teacher has not said their years, or has no free time.
 */
export function TeacherCard({ t, locale, teacher, soonest, onAbout, onBook }: Props) {
  const name = teacher.name ?? t.teacherFallback;
  const years = teacher.yearsOfExperience;
  // Arabic before Quran, as the design's cards have them.
  const subjects = [...teacher.subjects].sort();
  return (
    <li className="flex flex-col gap-4 rounded-button border border-line bg-surface p-5">
      <div className="flex items-center gap-4">
        <TeacherInitials name={name} size="large" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-lg leading-6 font-bold text-ink">
            <bdi>{name}</bdi>
          </h3>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {years === null || !soonest
              ? nextFreeText(t, locale, soonest)
              : plural(locale, years, t.book.experience)}
          </p>
          {subjects.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {subjects.map((subject) => (
                <li key={subject} className="flex">
                  <SubjectTag subject={subject} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {teacher.nationality && (
        <p className="flex items-center gap-2 text-sm leading-[22px] font-medium text-ink-muted">
          <GlobeIcon className="size-4 shrink-0" />
          {nationalityName(locale, teacher.nationality)}
        </p>
      )}
      <div className="mt-auto flex gap-2">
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
