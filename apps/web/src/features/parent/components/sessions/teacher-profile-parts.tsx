import type { FreeTime, CalendarDay } from "@/shared/utils/weekly-time";
import type { Honorific, Subject } from "@/shared/api/teacher-profile";
import { Button } from "@tibyan/ui";
import type { ReactNode } from "react";
import { titledName } from "@/shared/i18n/profile-format";
import { useI18n } from "@/shared/i18n/locale-data";
import { TeacherInitials } from "@/shared/components/session-card";
import { fill, formatTime, shortDay } from "@/shared/utils/session-format";
import { ClockIcon } from "@/shared/components/session-icons";
import { SubjectTag } from "@/shared/components/subject-tag";
import { nextFreeText } from "./teacher-card";

// The free times shown of one day; Book shows them all.
const SHOWN_TIMES = 6;

type ProfileHeaderProps = {
  name: string;
  called: Honorific | null;
  place: string;
  subjects: Subject[];
  ages: string;
  soonest: FreeTime | undefined;
  bookInstead: ReactNode;
  onBook: () => void;
  onPick: () => void;
};

/** The teacher's picture, name and booking button. */
export function ProfileHeader({
  name,
  called,
  place,
  subjects,
  ages,
  soonest,
  bookInstead,
  onBook,
  onPick,
}: ProfileHeaderProps) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const p = t.profile;
  return (
    <header className={CARD}>
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-6">
          <TeacherInitials name={name} size="profile" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-2xl leading-8 font-bold text-ink">
              <bdi>{titledName(t.honorific, called, name)}</bdi>
            </h1>
            {place && <p className="leading-6 font-medium text-ink-muted">{place}</p>}
            {(subjects.length > 0 || ages) && (
              <ul className="flex flex-wrap items-center gap-2">
                {subjects.map((subject) => (
                  <li key={subject} className="flex">
                    <SubjectTag subject={subject} />
                  </li>
                ))}
                {ages && (
                  <li className="inline-flex rounded-lg bg-info-tint px-2 py-1 text-sm leading-5 font-medium text-info">
                    {fill(p.ages, { range: ages })}
                  </li>
                )}
              </ul>
            )}
            <p className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
              <ClockIcon className="size-4 shrink-0" />
              {nextFreeText(t, locale, soonest)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:w-55">
          {bookInstead ?? (
            <>
              <Button disabled={!soonest} onClick={onBook}>
                {t.book.book}
              </Button>
              <Button variant="secondary" onClick={onPick}>
                {t.profile.pickAnother}
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

type FreeTimesProps = {
  week: { day: CalendarDay; times: FreeTime[] }[];
};

/** The teacher's free times this week. */
export function FreeTimes({ week }: FreeTimesProps) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const p = t.profile;
  return (
    <section aria-labelledby="availability-week" className={CARD}>
      <div className="flex flex-col gap-1">
        <h2 id="availability-week" className="leading-[22px] font-bold text-ink">
          {t.profile.availability}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted">
          {t.profile.availabilityNote}
        </p>
      </div>
      {week.length === 0 ? (
        <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.book.noFreeTime}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {week.map(({ day, times }) => (
            <li key={`${day.month}-${day.day}`} className="flex items-start gap-3">
              <span className="w-28 shrink-0 py-px text-sm leading-5 font-bold text-ink">
                {shortDay(locale, day)}
              </span>
              <span className="flex min-w-0 flex-1 items-start gap-1 text-sm leading-[22px] font-medium text-ink-muted">
                <ClockIcon className="mt-[3px] size-4 shrink-0" />
                {[
                  ...times.slice(0, SHOWN_TIMES).map(({ start }) => formatTime(locale, start)),
                  ...(times.length > SHOWN_TIMES
                    ? [fill(p.moreTimes, { count: String(times.length - SHOWN_TIMES) })]
                    : []),
                ].join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Card: radius/2xl, border/subtle, 24px padding, 16px gap, Elevation/1.
export const CARD =
  "flex flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
