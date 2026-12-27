import { AlertBanner, Button, SelectField, TextField } from "@tibyan/ui";
import { useId } from "react";
import { countryOptions } from "@/shared/utils/countries";
import {
  AwardIcon,
  BookOpenIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { isolate } from "@/shared/utils/session-format";
import {
  type DetailsProblems,
  byRecent,
  emptyExperience,
  emptyQualification,
  experienceDraft,
  putItem,
  qualificationDraft,
  removeItem,
  toggleAges,
  toggleSubject,
} from "@/features/teacher/utils/profile-edit";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Honorific, PROFILE_LIMITS } from "@/shared/api/teacher-profile";
import {
  AgeChips,
  ExperienceForm,
  QualificationForm,
  SubjectChips,
  TextArea,
} from "@/features/teacher/components/profile-forms";
import {
  CARD,
  FIELD_IDS,
  type Draft,
  type OpenForm,
  ListCard,
  Items,
  ExperienceItem,
  QualificationItem,
  EmptyList,
} from "./profile-parts";

/* ---------------------------------------------------------------------------------------------- */
/* Edit                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

export function EditProfile({
  draft,
  detailsProblems,
  onDraft,
  open,
  onOpen,
  saving,
  problem,
  onCancel,
  onSave,
}: {
  draft: Draft;
  detailsProblems: DetailsProblems;
  onDraft: (draft: Draft) => void;
  open: OpenForm | null;
  onOpen: (form: OpenForm | null) => void;
  saving: boolean;
  problem: "failed" | "finish-item" | null;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.profile;
  const id = useId();
  const nationalities = [{ value: "", label: t.notSet }, ...countryOptions(locale)];
  const problems = t.problems;
  const detailText = (problem: DetailsProblems[keyof DetailsProblems]) =>
    problem === "required" ? problems.required : problem ? problems[problem] : undefined;

  const experienceForm = open?.kind === "experience" ? open : null;
  const qualificationForm = open?.kind === "qualification" ? open : null;

  return (
    <>
      <TeacherPageHeader title={t.editTitle} subtitle={t.editSubtitle}>
        <div className="flex flex-wrap gap-4">
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            {t.cancel}
          </Button>
          <Button onClick={onSave} loading={saving}>
            {t.saveChanges}
          </Button>
        </div>
      </TeacherPageHeader>

      {problem && (
        <AlertBanner tone="danger">
          {problem === "failed" ? t.saveFailed : t.finishItem}
        </AlertBanner>
      )}

      {/* Profile details: the H5 title, a subtle line, then the rows, 16px apart. */}
      <section aria-labelledby={`${id}-details`} className={`${CARD} gap-4`}>
        <h2 id={`${id}-details`} className="text-lg leading-6 font-bold text-ink">
          {t.details}
        </h2>
        <hr aria-hidden="true" className="border-line" />
        {/* Full name beside Nationality, then Years beside Teaching subjects, 24px apart. */}
        <div className="grid gap-6 md:grid-cols-2">
          <TextField
            id={FIELD_IDS.name}
            label={t.fullName}
            aria-required
            autoComplete="name"
            maxLength={PROFILE_LIMITS.name}
            value={draft.name}
            error={detailText(detailsProblems.name)}
            onChange={(event) => onDraft({ ...draft, name: event.target.value })}
          />
          <SelectField
            id={`${id}-nationality`}
            label={t.nationalityLabel}
            options={nationalities}
            value={draft.nationality ?? ""}
            onChange={(event) => onDraft({ ...draft, nationality: event.target.value || null })}
          />
          <SelectField
            id={`${id}-honorific`}
            label={t.honorificLabel}
            hint={t.honorificHint}
            options={[
              { value: "", label: t.notSet },
              { value: "ustadh", label: t.honorifics.ustadh },
              { value: "ustadha", label: t.honorifics.ustadha },
            ]}
            value={draft.honorific ?? ""}
            onChange={(event) =>
              onDraft({ ...draft, honorific: (event.target.value || null) as Honorific | null })
            }
          />
          <SelectField
            id={`${id}-country`}
            label={t.countryLabel}
            options={nationalities}
            value={draft.country ?? ""}
            onChange={(event) => onDraft({ ...draft, country: event.target.value || null })}
          />
          <TextField
            id={`${id}-city`}
            label={t.cityLabel}
            maxLength={PROFILE_LIMITS.itemText}
            value={draft.city}
            onChange={(event) => onDraft({ ...draft, city: event.target.value })}
          />
          <TextField
            id={FIELD_IDS.years}
            label={t.yearsLabel}
            hint={t.yearsHint}
            inputMode="numeric"
            dir="ltr"
            maxLength={2}
            value={draft.years}
            error={detailText(detailsProblems.yearsOfExperience)}
            onChange={(event) => onDraft({ ...draft, years: event.target.value })}
          />
          <SubjectChips
            label={t.subjectsLabel}
            help={t.subjectsHelp}
            chosen={draft.subjects}
            onToggle={(subject) =>
              onDraft({ ...draft, subjects: toggleSubject(draft.subjects, subject) })
            }
          />
          <div id={FIELD_IDS.ages} tabIndex={-1} className="rounded-control focus:outline-none">
            <AgeChips
              label={t.agesLabel}
              help={t.agesHelp}
              chosen={draft.ageBands}
              error={detailText(detailsProblems.ageBands)}
              onToggle={(band) => onDraft({ ...draft, ageBands: toggleAges(draft.ageBands, band) })}
            />
          </div>
        </div>
        <TextArea
          id={`${id}-background`}
          label={t.backgroundLabel}
          max={PROFILE_LIMITS.background}
          value={draft.background}
          onChange={(background) => onDraft({ ...draft, background })}
        />
        {draft.subjects.map((subject) => (
          <TextArea
            key={subject}
            id={`${id}-teaches-${subject}`}
            label={t.teachesLabels[subject]}
            max={PROFILE_LIMITS.teaches}
            value={draft.teaches[subject]}
            onChange={(text) =>
              onDraft({ ...draft, teaches: { ...draft.teaches, [subject]: text } })
            }
          />
        ))}
      </section>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <ListCard
          title={t.experience}
          className="xl:flex-1"
          action={
            !(experienceForm && experienceForm.index === null) &&
            draft.experiences.length > 0 && (
              <Button
                variant="secondary"
                disabled={open !== null}
                onClick={() =>
                  onOpen({ kind: "experience", index: null, draft: emptyExperience() })
                }
              >
                <PlusIcon />
                {t.addExperience}
              </Button>
            )
          }
        >
          {experienceForm && experienceForm.index === null && (
            <ExperienceForm
              title={t.addExperience}
              draft={experienceForm.draft}
              onChange={(next) => onOpen({ ...experienceForm, draft: next })}
              onCancel={() => onOpen(null)}
              onSave={(item) => {
                onDraft({
                  ...draft,
                  experiences: byRecent(putItem(draft.experiences, null, item)),
                });
                onOpen(null);
              }}
            />
          )}
          {draft.experiences.length === 0 && !experienceForm ? (
            <EmptyList
              icon={<BookOpenIcon />}
              title={t.emptyExperienceTitle}
              body={t.emptyExperienceBody}
              action={t.addExperience}
              onAction={() => onOpen({ kind: "experience", index: null, draft: emptyExperience() })}
            />
          ) : (
            <Items>
              {draft.experiences.map((item, index) =>
                experienceForm?.index === index ? (
                  <li key={index} className="py-4">
                    <ExperienceForm
                      title={t.editExperience}
                      draft={experienceForm.draft}
                      onChange={(next) => onOpen({ ...experienceForm, draft: next })}
                      onCancel={() => onOpen(null)}
                      onSave={(saved) => {
                        onDraft({
                          ...draft,
                          experiences: byRecent(putItem(draft.experiences, index, saved)),
                        });
                        onOpen(null);
                      }}
                    />
                  </li>
                ) : (
                  <ExperienceItem
                    key={index}
                    item={item}
                    actions={
                      <ItemActions
                        name={item.title}
                        editLabel={t.editEntry}
                        removeLabel={t.removeEntry}
                        disabled={open !== null}
                        onEdit={() =>
                          onOpen({ kind: "experience", index, draft: experienceDraft(item) })
                        }
                        onRemove={() =>
                          onDraft({ ...draft, experiences: removeItem(draft.experiences, index) })
                        }
                      />
                    }
                  />
                ),
              )}
            </Items>
          )}
        </ListCard>

        <ListCard
          title={t.qualifications}
          className="xl:w-[520px] xl:shrink-0"
          action={
            !(qualificationForm && qualificationForm.index === null) &&
            draft.qualifications.length > 0 && (
              <Button
                variant="secondary"
                disabled={open !== null}
                onClick={() =>
                  onOpen({ kind: "qualification", index: null, draft: emptyQualification() })
                }
              >
                <PlusIcon />
                {t.addQualification}
              </Button>
            )
          }
        >
          {qualificationForm && qualificationForm.index === null && (
            <QualificationForm
              title={t.addQualification}
              draft={qualificationForm.draft}
              onChange={(next) => onOpen({ ...qualificationForm, draft: next })}
              onCancel={() => onOpen(null)}
              onSave={(item) => {
                onDraft({ ...draft, qualifications: putItem(draft.qualifications, null, item) });
                onOpen(null);
              }}
            />
          )}
          {draft.qualifications.length === 0 && !qualificationForm ? (
            <EmptyList
              icon={<AwardIcon />}
              title={t.emptyQualificationsTitle}
              body={t.emptyQualificationsBody}
              action={t.addQualification}
              onAction={() =>
                onOpen({ kind: "qualification", index: null, draft: emptyQualification() })
              }
            />
          ) : (
            <Items>
              {draft.qualifications.map((item, index) =>
                qualificationForm?.index === index ? (
                  <li key={index} className="py-4">
                    <QualificationForm
                      title={t.editQualification}
                      draft={qualificationForm.draft}
                      onChange={(next) => onOpen({ ...qualificationForm, draft: next })}
                      onCancel={() => onOpen(null)}
                      onSave={(saved) => {
                        onDraft({
                          ...draft,
                          qualifications: putItem(draft.qualifications, index, saved),
                        });
                        onOpen(null);
                      }}
                    />
                  </li>
                ) : (
                  <QualificationItem
                    key={index}
                    item={item}
                    actions={
                      <ItemActions
                        name={item.name}
                        editLabel={t.editQualificationLabel}
                        removeLabel={t.removeQualification}
                        disabled={open !== null}
                        onEdit={() =>
                          onOpen({ kind: "qualification", index, draft: qualificationDraft(item) })
                        }
                        onRemove={() =>
                          onDraft({
                            ...draft,
                            qualifications: removeItem(draft.qualifications, index),
                          })
                        }
                      />
                    }
                  />
                ),
              )}
            </Items>
          )}
        </ListCard>
      </div>
    </>
  );
}

/** Edit and Remove: ghost icon buttons, 44px or more, 8px apart. */
function ItemActions({
  name,
  editLabel,
  removeLabel,
  disabled,
  onEdit,
  onRemove,
}: {
  name: string;
  editLabel: string;
  removeLabel: string;
  disabled: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const BUTTON = `grid size-11 place-items-center rounded-full sm:size-14 text-on-secondary hover:bg-background disabled:cursor-not-allowed disabled:text-ink-disabled ${FOCUS_RING}`;
  return (
    <>
      <button
        type="button"
        aria-label={`${editLabel}: ${isolate(name)}`}
        disabled={disabled}
        onClick={onEdit}
        className={BUTTON}
      >
        <PencilIcon className="size-6" />
      </button>
      <button
        type="button"
        aria-label={`${removeLabel}: ${isolate(name)}`}
        disabled={disabled}
        onClick={onRemove}
        className={BUTTON}
      >
        <TrashIcon className="size-6" />
      </button>
    </>
  );
}
