import { Button } from "@tibyan/ui";
import type { RefObject } from "react";
import {
  AwardIcon,
  BookOpenIcon,
  GlobeIcon,
  PencilIcon,
} from "@/shared/components/dashboard-icons";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { fill } from "@/shared/utils/session-format";
import {
  byRecent,
  emptyExperience,
  emptyQualification,
} from "@/features/teacher/utils/profile-edit";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { ageRange, countryName, placeText, titledName } from "@/shared/i18n/profile-format";
import type { TeacherProfile } from "@/shared/api/teacher-profile";
import {
  CARD,
  type OpenForm,
  SubjectTags,
  ListCard,
  Items,
  ExperienceItem,
  QualificationItem,
  EmptyList,
} from "./profile-parts";

/* ---------------------------------------------------------------------------------------------- */
/* View                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

/** The teacher's profile as parents see it. */
export function ViewProfile({
  profile,
  onEdit,
  headingRef,
}: {
  profile: TeacherProfile;
  onEdit: (form?: OpenForm | null) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.profile;
  const experiences = byRecent(profile.experiences);
  const place = placeText(locale, profile.city, profile.country);
  const described = profile.subjects.filter((subject) => profile.teaches[subject]);

  return (
    <>
      <TeacherPageHeader title={t.title} subtitle={t.subtitle}>
        <Button
          variant="secondary"
          className="w-full sm:w-auto sm:self-start lg:self-auto"
          onClick={() => onEdit()}
        >
          <PencilIcon />
          {t.edit}
        </Button>
      </TeacherPageHeader>

      {/* Profile card · Identity: the name (H3), then the nationality and the subjects, 8px
          apart; the years box at the end, 24px away. */}
      <section
        aria-labelledby="teacher-name"
        className={`${CARD} gap-4 sm:flex-row sm:items-center sm:gap-6`}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2
            id="teacher-name"
            ref={headingRef}
            tabIndex={-1}
            className="text-2xl leading-8 font-bold text-ink focus:outline-none"
          >
            <bdi>{titledName(dict.sessions.honorific, profile.honorific, profile.name ?? "")}</bdi>
          </h2>
          {place && <p className="leading-6 font-medium text-ink-muted">{place}</p>}
          {profile.nationality && (
            <p className="flex items-center gap-2 leading-6 font-medium text-ink-muted">
              <GlobeIcon />
              {fill(t.nationality, { country: countryName(locale, profile.nationality) })}
            </p>
          )}
          {profile.subjects.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.teaches}</span>
              <SubjectTags subjects={profile.subjects} />
              {profile.ageBands.length > 0 && (
                <span className="inline-flex rounded-lg bg-info-tint px-2 py-1 text-sm leading-5 font-medium text-info">
                  {fill(dict.sessions.profile.ages, { range: ageRange(profile.ageBands) })}
                </span>
              )}
            </div>
          )}
        </div>
        {/* The years: a pill above the name on phones, a box at the end from tablets up. */}
        {profile.yearsOfExperience !== null && (
          <p className="order-first flex shrink-0 items-baseline gap-1 self-start rounded-full bg-secondary px-3 py-1 text-on-secondary sm:order-none sm:flex-col sm:items-center sm:gap-0 sm:self-auto sm:rounded-card sm:px-6 sm:py-3 sm:text-center">
            <span className="text-sm leading-5 font-bold sm:text-[32px] sm:leading-10">
              {profile.yearsOfExperience}
            </span>
            <span className="text-sm leading-5 font-bold">
              {plural(locale, profile.yearsOfExperience, t.yearsTeaching)}
            </span>
          </p>
        )}
      </section>

      {(profile.background || described.length > 0) && (
        <ListCard title={t.background}>
          {profile.background && (
            <p dir="auto" className="leading-6 font-medium whitespace-pre-line text-ink">
              {profile.background}
            </p>
          )}
          {described.map((subject) => (
            <div key={subject} className="flex flex-col pt-3 leading-6 font-medium text-ink">
              <h3 className="text-sm font-bold text-ink-muted">{t.subjects[subject]}</h3>
              <p>
                <bdi>{profile.teaches[subject]}</bdi>
              </p>
            </div>
          ))}
        </ListCard>
      )}

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <ListCard title={t.experience} className="xl:flex-1">
          {experiences.length === 0 ? (
            <EmptyList
              icon={<BookOpenIcon />}
              title={t.emptyExperienceTitle}
              body={t.emptyExperienceBody}
              action={t.addExperience}
              onAction={() => onEdit({ kind: "experience", index: null, draft: emptyExperience() })}
            />
          ) : (
            <Items>
              {experiences.map((item, index) => (
                <ExperienceItem key={index} item={item} />
              ))}
            </Items>
          )}
        </ListCard>
        <ListCard title={t.qualifications} className="xl:w-[480px] xl:shrink-0">
          {profile.qualifications.length === 0 ? (
            <EmptyList
              icon={<AwardIcon />}
              title={t.emptyQualificationsTitle}
              body={t.emptyQualificationsBody}
              action={t.addQualification}
              onAction={() =>
                onEdit({ kind: "qualification", index: null, draft: emptyQualification() })
              }
            />
          ) : (
            <Items>
              {profile.qualifications.map((item, index) => (
                <QualificationItem key={index} item={item} />
              ))}
            </Items>
          )}
        </ListCard>
      </div>
    </>
  );
}
