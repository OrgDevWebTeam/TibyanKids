import { Button } from "@tibyan/ui";
import { useI18n } from "@/i18n/locale-data";
import { type FamilyTeacher } from "./family-sessions";
import { TeacherInitials } from "./session-card";
import { formatTime, shortDay } from "./session-format";
import { ArrowBackIcon, ClockIcon } from "./session-icons";
import { nextFreeText } from "./teacher-card";
import { addDays, freeTimesOn, soonestFree, zonedNow } from "./weekly-time";

// Card: radius/2xl, border/subtle, 24px padding, 16px gap, Elevation/1.
const CARD =
  "flex flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

type Props = {
  teacher: FamilyTeacher;
  minutes: number;
  onBack: () => void;
  onBook: () => void;
  onPick: () => void;
};

/**
 * Teacher profile (About): Back to teachers, the teacher's header (initials, name, next free time,
 * Book and Pick another time) and Availability this week, from the teacher's weekly hours. The API
 * has no other teacher details yet, so Background, What she has taught, What she teaches on Tibyan
 * and Qualifications, and the header's place, languages and subject tags, are left out.
 */
export function TeacherProfile({ teacher, minutes, onBack, onBook, onPick }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const name = teacher.name ?? t.teacherFallback;
  const now = zonedNow(new Date(), teacher.timeZone);
  const soonest = soonestFree(teacher, minutes, now);
  // The coming seven days that still have a free time.
  const week = Array.from({ length: 7 }, (_, index) => addDays(now.today, index))
    .map((day) => ({ day, times: freeTimesOn(teacher, minutes, day, now) }))
    .filter(({ times }) => times.length > 0);

  return (
    <>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <ArrowBackIcon className="size-4 shrink-0 text-primary" />
        {t.profile.back}
      </button>

      {/* Teacher header: the 96px initials, the name (H3) and the next free time, 8px apart, then
          the actions (220px, 8px apart); 24px between them. */}
      <header className={CARD}>
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-6">
            <TeacherInitials name={name} size="profile" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <h1 className="text-2xl leading-8 font-bold text-ink">
                <bdi>{name}</bdi>
              </h1>
              <p className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
                <ClockIcon className="size-4 shrink-0" />
                {nextFreeText(t, locale, soonest)}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:w-55">
            <Button disabled={!soonest} onClick={onBook}>
              {t.book.book}
            </Button>
            <Button variant="secondary" onClick={onPick}>
              {t.profile.pickAnother}
            </Button>
          </div>
        </div>
      </header>

      <section aria-labelledby="availability-week" className={`${CARD} xl:w-[400px]`}>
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
                  {times.map((time) => formatTime(locale, time)).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
