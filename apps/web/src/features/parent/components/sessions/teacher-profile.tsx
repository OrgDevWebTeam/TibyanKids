import { Button } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useState } from "react";
import { plural } from "@/shared/i18n/format";
import { nationalityName } from "@/shared/i18n/nationality";
import {
  ageRange,
  experienceDates,
  placeText,
  postLength,
  titledName,
} from "@/shared/i18n/profile-format";
import { type ParentTeacherProfile, getChildTeacherProfile } from "@/shared/api/teacher-profile";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { type FamilyTeacher } from "@/shared/utils/family-sessions";
import { TeacherInitials } from "@/shared/components/session-card";
import { fill, formatTime, isolate, shortDay } from "@/shared/utils/session-format";
import {
  ArrowBackIcon,
  AwardIcon,
  BookOpenIcon,
  ClockIcon,
  GraduationCapIcon,
  LanguagesIcon,
  MedalIcon,
} from "@/shared/components/session-icons";
import { SubjectTag } from "@/shared/components/subject-tag";
import { nextFreeText } from "./teacher-card";
import { addDays, freeTimesOn, soonestFree, zonedNow } from "@/shared/utils/weekly-time";

// Card: radius/2xl, border/subtle, 24px padding, 16px gap, Elevation/1.
const CARD =
  "flex flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

// The free times shown of one day; Book shows them all.
const SHOWN_TIMES = 6;

// The icons of What she has taught, in turn (decorative).
const TAUGHT_ICONS = [AwardIcon, BookOpenIcon, LanguagesIcon];

type Props = {
  teacher: FamilyTeacher;
  /** One of the family's children this teacher teaches: the profile is read through them. None
   * before the family has a child. */
  childId?: string;
  onBack: () => void;
  onBook: () => void;
  onPick: () => void;
  /** In place of Book and Pick another time when the plan has no session left. */
  bookInstead?: ReactNode;
};

/**
 * Teacher profile (About), Figma "Parent Dashboard" section 14 (`670:76488`): Back to teachers, the
 * teacher's header (initials, name, city and nationality, subject and age tags, next free time, Book
 * and Pick another time), then Background, What she has taught and What she teaches on Tibyan beside
 * Availability this week and Qualifications. A part the teacher has not filled in is left out. The details come from the teacher's profile (FE-08, Mousa's contract); until it
 * loads, or when the API has none, the page shows the header and the week only.
 *
 * The headings say "she" or "he" once the teacher chose Ustadha or Ustadh, else neither.
 */
export function TeacherProfile({ teacher, childId, onBack, onBook, onPick, bookInstead }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const p = t.profile;
  const details = useTeacherDetails(childId, teacher.id);
  const name = details?.name ?? teacher.name ?? t.teacherFallback;
  const called = details?.honorific ?? teacher.honorific ?? null;
  const words = called ?? "other";
  const place = [
    details && placeText(locale, details.city, details.country),
    details?.nationality &&
      fill(p.nationality, { country: nationalityName(locale, details.nationality, called) }),
  ]
    .filter(Boolean)
    .join(" · ");
  // Arabic before Quran, as the design has them.
  const subjects = [...(details?.subjects ?? teacher.subjects)].sort();
  const ages = ageRange(details?.ageBands ?? teacher.ageBands ?? []);
  const taught = subjects
    .map((subject) => ({
      subject,
      line: [details?.teaches[subject], ages && fill(p.agesLine, { range: ages })]
        .filter(Boolean)
        .join(" · "),
    }))
    .filter(({ line }) => line);
  const now = new Date();
  const { today } = zonedNow(now, teacher.familyTimeZone);
  const soonest = soonestFree(teacher, now);
  // The coming seven days that still have a free time.
  const week = Array.from({ length: 7 }, (_, index) => addDays(today, index))
    .map((day) => ({ day, times: freeTimesOn(teacher, day, now) }))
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

      {/* Content: Column 1 (fill) beside Column 2 (400px), 24px apart. */}
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {details && (details.background || details.experiences.length > 0 || taught.length > 0) && (
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {details.background && (
              <ProfileCard title={p.background}>
                <p dir="auto" className="leading-6 font-medium whitespace-pre-line text-ink-muted">
                  {details.background}
                </p>
              </ProfileCard>
            )}
            {details.experiences.length > 0 && (
              <ProfileCard title={p.hasTaught[words]}>
                <ul className="flex flex-col gap-4">
                  {details.experiences.map((item, index) => {
                    const Icon = TAUGHT_ICONS[index % TAUGHT_ICONS.length] ?? BookOpenIcon;
                    const { years } = postLength(item, now);
                    const place = isolate(item.organization);
                    return (
                      <ProfileItem
                        key={index}
                        icon={<Icon className="size-5" />}
                        title={item.title}
                        line={
                          years > 0
                            ? fill(plural(locale, years, p.yearsAt), { place })
                            : `${place} · ${experienceDates(locale, item, p.present)}`
                        }
                        more={item.taught}
                      />
                    );
                  })}
                </ul>
              </ProfileCard>
            )}
            {taught.length > 0 && (
              <ProfileCard title={p.teachesHere[words]}>
                <ul className="flex flex-col gap-4">
                  {taught.map(({ subject, line }) => (
                    <li key={subject} className="flex items-start gap-3">
                      <span className="flex shrink-0">
                        <SubjectTag subject={subject} />
                      </span>
                      <span className="min-w-0 flex-1 py-[3px] text-sm leading-[22px] font-medium text-ink">
                        <bdi>{line}</bdi>
                      </span>
                    </li>
                  ))}
                </ul>
              </ProfileCard>
            )}
          </div>
        )}
        <div className="flex flex-col gap-6 xl:w-[400px] xl:shrink-0">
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
              <p className="text-sm leading-[22px] font-medium text-ink-muted">
                {t.book.noFreeTime}
              </p>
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
                        ...times
                          .slice(0, SHOWN_TIMES)
                          .map(({ start }) => formatTime(locale, start)),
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
          {details && details.qualifications.length > 0 && (
            <ProfileCard title={p.qualifications}>
              <ul className="flex flex-col gap-4">
                {details.qualifications.map((item, index) => (
                  <ProfileItem
                    key={index}
                    icon={
                      index % 2 === 0 ? (
                        <MedalIcon className="size-5" />
                      ) : (
                        <GraduationCapIcon className="size-5" />
                      )
                    }
                    title={item.name}
                    line={item.institution}
                  />
                ))}
              </ul>
            </ProfileCard>
          )}
        </div>
      </div>
    </>
  );
}

/** The teacher's profile, read once the page opens; undefined while it loads or when it fails. */
function useTeacherDetails(childId: string | undefined, teacherId: string) {
  const [details, setDetails] = useState<ParentTeacherProfile>();
  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let current = true;
    void getChildTeacherProfile(session.token, childId, teacherId).then((result) => {
      if (current && result.ok) setDetails(result.data);
    });
    return () => {
      current = false;
    };
  }, [childId, teacherId]);
  return details;
}

/** A section card of the profile: its heading (H6), then its content, 16px apart. */
function ProfileCard({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={CARD}>
      <h2 id={id} className="leading-[22px] font-bold text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** An item: the 40px icon bubble (primary at 12%), then its title and the line under it. */
function ProfileItem({
  icon,
  title,
  line,
  more,
}: {
  icon: ReactNode;
  title: string;
  line: string;
  /** What was taught there, when the teacher said. */
  more?: string;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,#5b2eff_12%,transparent)] text-primary">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm leading-5 font-bold text-ink">
          <bdi>{title}</bdi>
        </span>
        <span className="text-sm leading-[22px] font-medium text-ink-muted">
          <bdi>{line}</bdi>
        </span>
        {more && (
          <span className="text-sm leading-[22px] font-medium text-ink-muted">
            <bdi>{more}</bdi>
          </span>
        )}
      </span>
    </li>
  );
}
