import { Button } from "@tibyan/ui";
import { type ReactNode } from "react";
import { type Locale } from "@/shared/i18n/config";
import { plural } from "@/shared/i18n/format";
import { type Dictionary } from "@/shared/i18n/locale-data";
import { nationalityName } from "@/shared/i18n/nationality";
import { ageRange, titledName } from "@/shared/i18n/profile-format";
import { type FamilyTeacher } from "@/shared/utils/family-sessions";
import { TeacherInitials } from "@/shared/components/session-card";
import { fill, formatTime, isolate, shortDay } from "@/shared/utils/session-format";
import { GlobeIcon, UsersIcon } from "@/shared/components/session-icons";
import { SubjectTag } from "@/shared/components/subject-tag";
import { type FreeTime } from "@/shared/utils/weekly-time";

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
  /** In place of Book when the plan has no session left. */
  bookInstead?: ReactNode;
};

/**
 * PD/Teacher card: radius/xl, border/subtle, 20px padding, 16px gap. The 64px initials and the
 * name (H5) with the years of experience, the city and the subject tags, then the nationality and the
 * ages, then About and Book side by side. What the teacher has not filled in is left out. The Meta
 * line shows the next free time instead when they have not said their years, or have no free time.
 */
export function TeacherCard({ t, locale, teacher, soonest, onAbout, onBook, bookInstead }: Props) {
  const name = teacher.name ?? t.teacherFallback;
  const years = teacher.yearsOfExperience;
  // Arabic before Quran, as the design's cards have them.
  const subjects = [...teacher.subjects].sort();
  const ages = teacher.ageBands ?? [];
  const line =
    years === null || !soonest
      ? nextFreeText(t, locale, soonest)
      : plural(locale, years, t.book.experience);
  return (
    <li className="flex flex-col gap-4 rounded-button border border-line bg-surface p-5">
      <div className="flex items-center gap-4">
        <TeacherInitials name={name} size="large" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-lg leading-6 font-bold text-ink">
            <bdi>{titledName(t.honorific, teacher.honorific, name)}</bdi>
          </h3>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {[line, teacher.city && isolate(teacher.city)].filter(Boolean).join(" · ")}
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
      {(teacher.nationality || ages.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm leading-[22px] font-medium text-ink-muted">
          {teacher.nationality && (
            <p className="flex items-center gap-2">
              <GlobeIcon className="size-4 shrink-0" />
              {nationalityName(locale, teacher.nationality, teacher.honorific)}
            </p>
          )}
          {ages.length > 0 && (
            <p className="flex items-center gap-2">
              <UsersIcon className="size-4 shrink-0" />
              {fill(t.book.teachesAges, { range: ageRange(ages) })}
            </p>
          )}
        </div>
      )}
      <div className="mt-auto flex gap-2">
        <Button variant="secondary" className="min-w-0 flex-1" onClick={onAbout}>
          {t.book.about}
        </Button>
        {bookInstead ?? (
          <Button className="min-w-0 flex-1" disabled={!soonest} onClick={onBook}>
            {t.book.book}
          </Button>
        )}
      </div>
    </li>
  );
}
