import { Button } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useState } from "react";
import { countryName, experienceDates, placeText } from "@/i18n/profile-format";
import {
  type ParentTeacherProfile,
  type ProfileSubject,
  getChildTeacherProfile,
} from "@/lib/api/teacher-profile";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { type FamilyTeacher } from "./family-sessions";
import { TeacherInitials } from "./session-card";
import { formatTime, shortDay } from "./session-format";
import { ArrowBackIcon, BookOpenIcon, ClockIcon, GraduationCapIcon } from "./session-icons";
import { nextFreeText } from "./teacher-card";
import { addDays, freeTimesOn, soonestFree, zonedNow } from "./weekly-time";

// Card: radius/2xl, border/subtle, 24px padding, 16px gap, Elevation/1.
const CARD =
  "flex flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

type Props = {
  teacher: FamilyTeacher;
  /** One of the family's children this teacher teaches: the profile is read through them. */
  childId?: string;
  minutes: number;
  onBack: () => void;
  onBook: () => void;
  onPick: () => void;
};

/**
 * Teacher profile (About), Figma "Parent Dashboard" section 14 (`670:76488`): Back to teachers, the
 * teacher's header (initials, name, country and nationality, subject tags, next free time, Book and
 * Pick another time), then Background and Teaching experience beside Availability this week and
 * Qualifications. The details come from the teacher's profile (FE-08, Mousa's contract); until it
 * loads, or when the API has none, the page shows the header and the week only.
 *
 * As Ola decided (11/12): no city, no languages and no description per subject, so the header says
 * the country and the nationality, and "What she teaches on Tibyan" (a subject and its description)
 * is left out, as its tags are in the header. The "Ages 6–11" tag has no field in the API. The
 * headings are not gendered ("Teaching experience" for "What she has taught"): the API does not
 * say the teacher's gender.
 */
export function TeacherProfile({ teacher, childId, minutes, onBack, onBook, onPick }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const p = t.profile;
  const details = useTeacherDetails(childId, teacher.id);
  const name = details?.name ?? teacher.name ?? t.teacherFallback;
  const place = details
    ? [
        placeText(locale, "", details.country),
        details.nationality
          ? p.nationality.replace("{country}", countryName(locale, details.nationality))
          : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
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
              {place && <p className="leading-6 font-medium text-ink-muted">{place}</p>}
              {details && details.subjects.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {details.subjects.map((item) => (
                    <li key={item.subject}>
                      <SubjectTag subject={item.subject} />
                    </li>
                  ))}
                </ul>
              )}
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

      {/* Content: Column 1 (fill) beside Column 2 (400px), 24px apart. */}
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {details && (details.bio || details.experiences.length > 0) && (
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {details.bio && (
              <ProfileCard title={p.background}>
                <p dir="auto" className="leading-6 font-medium whitespace-pre-line text-ink-muted">
                  {details.bio}
                </p>
              </ProfileCard>
            )}
            {details.experiences.length > 0 && (
              <ProfileCard title={p.experience}>
                <ul className="flex flex-col gap-4">
                  {details.experiences.map((item, index) => (
                    <ProfileItem
                      key={index}
                      icon={<BookOpenIcon className="size-5" />}
                      title={item.title}
                      line={`${item.place} · ${experienceDates(locale, item, p.present)}`}
                    />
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
                      {times.map((time) => formatTime(locale, time)).join(" · ")}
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
                    icon={<GraduationCapIcon className="size-5" />}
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
    if (!childId || session.status !== "signed-in") return;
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
function ProfileItem({ icon, title, line }: { icon: ReactNode; title: string; line: string }) {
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
      </span>
    </li>
  );
}

// PD/Subject tag: color/domain/<subject>/tint behind color/domain/<subject>/text (the dark values
// are the growth cards' Arabic pair and the green of the dark theme).
const SUBJECT_TAG: Record<ProfileSubject["subject"], string> = {
  quran:
    "bg-[#d4f7e6] text-[#0f7a52] in-data-[theme=dark]:bg-[#0a5238] in-data-[theme=dark]:text-[#96eabe]",
  arabic:
    "bg-[#fff4de] text-[#e5a300] in-data-[theme=dark]:bg-[#604607] in-data-[theme=dark]:text-[#ffdd99]",
};

export function SubjectTag({ subject }: { subject: ProfileSubject["subject"] }) {
  const { dict } = useI18n();
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-sm leading-5 font-bold ${SUBJECT_TAG[subject]}`}
    >
      {dict.sessions.subjects[subject]}
    </span>
  );
}
