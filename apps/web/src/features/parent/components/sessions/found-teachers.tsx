import type { ReactNode } from "react";
import { type NavigateFunction, type Location, Link } from "react-router";
import {
  type TeacherFilter,
  isFiltering,
  slotToBook,
} from "@/features/parent/utils/teacher-filter";
import { type FamilyTeacher, soonestFirst } from "@/shared/utils/family-sessions";
import { ArrowBackIcon } from "@/shared/components/session-icons";
import { TeacherCard } from "@/features/parent/components/sessions/teacher-card";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

type BookHeaderProps = {
  sessionsPath: string;
  noneLeft: boolean;
};

/** The title, and the way back. */
export function BookHeader({ sessionsPath, noneLeft }: BookHeaderProps) {
  const { dict } = useI18n();
  const t = dict.sessions;
  return (
    <header className="flex flex-col gap-4">
      <Link
        to={sessionsPath}
        className="inline-flex items-center gap-1 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <ArrowBackIcon className="size-4 shrink-0 text-primary" />
        {t.book.back}
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-[2rem] leading-10 font-bold text-ink">
          {noneLeft ? dict.planLimit.teachersTitle : t.book.title}
        </h1>
        <p className="leading-6 font-medium text-ink-muted">
          {noneLeft ? dict.planLimit.teachersIntro : t.book.subtitle}
        </p>
      </div>
    </header>
  );
}

type FoundTeachersProps = {
  found: FamilyTeacher[];
  filter: TeacherFilter;
  teachers: FamilyTeacher[];
  now: Date;
  navigate: NavigateFunction;
  location: Location;
  openBook: (teacher: FamilyTeacher) => void;
  bookInstead: (teacher: FamilyTeacher, className: string) => ReactNode | undefined;
};

/** The teachers that fit the filter. */
export function FoundTeachers({
  found,
  filter,
  teachers,
  now,
  navigate,
  location,
  openBook,
  bookInstead,
}: FoundTeachersProps) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  return (
    <section aria-labelledby="teachers-heading" className="flex flex-col gap-6">
      {/* Results header: the count (H6) and the order (Body Small). */}
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 id="teachers-heading" className="flex-1 leading-[22px] font-bold text-ink">
          {plural(locale, found.length, isFiltering(filter) ? t.book.filtered : t.book.showing)}
        </h2>
        {found.length > 1 && (
          <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.book.sorted}</p>
        )}
      </div>
      {teachers.length === 0 ? (
        <p className="leading-6 font-medium text-ink-muted">{t.book.noTeachers}</p>
      ) : (
        <ul className="grid gap-6 lg:grid-cols-2">
          {soonestFirst(found, now).map((teacher) => (
            <TeacherCard
              key={teacher.id}
              t={t}
              locale={locale}
              teacher={teacher}
              soonest={slotToBook(teacher, filter, now)}
              onAbout={() => void navigate(location.pathname, { state: { teacher: teacher.id } })}
              onBook={() => openBook(teacher)}
              bookInstead={bookInstead(teacher, "min-w-0 flex-1")}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
