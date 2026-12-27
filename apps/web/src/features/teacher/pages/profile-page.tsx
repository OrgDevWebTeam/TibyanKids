import { AlertBanner, Button, SelectField, TextField } from "@tibyan/ui";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { useLoaderData } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { countryOptions } from "@/shared/utils/countries";
import {
  AwardIcon,
  BookOpenIcon,
  GlobeIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { SuccessToast, TeacherPageHeader } from "@/shared/components/teacher-frame";
import { fill, isolate } from "@/shared/utils/session-format";
import {
  type DetailsProblems,
  type ExperienceDraft,
  type QualificationDraft,
  type Subject,
  byRecent,
  checkDetails,
  emptyExperience,
  emptyQualification,
  experienceDraft,
  hasChanges,
  isClean,
  postLength,
  putItem,
  qualificationDraft,
  removeItem,
  toYears,
  toggleAges,
  toggleSubject,
  yearsText,
} from "@/features/teacher/utils/profile-edit";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  ageRange,
  countryName,
  experienceDates,
  placeText,
  titledName,
} from "@/shared/i18n/profile-format";
import { type ApiResult } from "@/shared/api/client";
import {
  type Experience,
  type Honorific,
  type ProfileFields,
  PROFILE_LIMITS,
  type Qualification,
  type TeacherProfile,
  editableFields,
  getMyProfile,
  saveMyProfile,
} from "@/shared/api/teacher-profile";
import { getSession } from "@/shared/session/session-store";
import {
  AgeChips,
  ExperienceForm,
  QualificationForm,
  SubjectChips,
  TextArea,
} from "@/features/teacher/components/profile-forms";

// The teacher's own profile (FE-08, Figma "tibyan v2", 1 · Profile: View, Edit, Add experience,
// Edit qualification, Empty sections, Saved). View shows what parents read before booking; Edit
// changes the details and the two lists in place, and Save changes sends the whole profile
// (PUT /teacher/profile, Mousa's contract v1.2).

type Data = { profile: ApiResult<TeacherProfile> };

export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return { profile: await getMyProfile(session.token) };
}

export function Component() {
  const data = useLoaderData<Data>();
  if (!data.profile.ok) return <LoadFailed />;
  return <ProfileScreen initial={data.profile.data} />;
}

/** Card: radius/2xl, border/subtle, 24px padding (16px on phones), Elevation/1, no gap. */
const CARD =
  "flex min-w-0 flex-col rounded-card border border-line bg-surface p-4 lg:p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

/** The details fields, so Save changes can move the focus to a problem. */
const FIELD_IDS = {
  name: "profile-full-name",
  years: "profile-years",
  ages: "profile-ages",
} as const;

/** The Edit form: the profile's fields, with the years as typed. */
type Draft = Omit<ProfileFields, "yearsOfExperience"> & { years: string };

function toDraft(profile: TeacherProfile): Draft {
  const { yearsOfExperience, ...fields } = editableFields(profile);
  return {
    ...fields,
    experiences: byRecent(fields.experiences),
    years: yearsText(yearsOfExperience),
  };
}

/** The item form that is open: one at a time, for a new item (index null) or an existing one. */
type OpenForm =
  | { kind: "experience"; index: number | null; draft: ExperienceDraft }
  | { kind: "qualification"; index: number | null; draft: QualificationDraft };

function ProfileScreen({ initial }: { initial: TeacherProfile }) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const [profile, setProfile] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState<OpenForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<"failed" | "finish-item" | null>(null);
  const [toast, setToast] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  function startEditing(form: OpenForm | null = null) {
    setDraft(toDraft(profile));
    setTried(false);
    setOpen(form);
    setProblem(null);
    setToast(false);
  }

  function stopEditing() {
    setDraft(null);
    setOpen(null);
    setProblem(null);
  }

  async function save() {
    if (!draft) return;
    if (open) {
      setProblem("finish-item");
      return;
    }
    setTried(true);
    const found = checkDetails(draft.name, draft.years, draft.ageBands);
    if (!isClean(found)) {
      setProblem(null);
      const first = found.name ? "name" : found.yearsOfExperience ? "years" : "ages";
      document.getElementById(FIELD_IDS[first])?.focus();
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving(true);
    setProblem(null);
    const { years, ...rest } = draft;
    const fields: ProfileFields = {
      ...rest,
      name: rest.name.trim(),
      city: rest.city.trim(),
      background: rest.background.trim(),
      teaches: { quran: rest.teaches.quran.trim(), arabic: rest.teaches.arabic.trim() },
      yearsOfExperience: toYears(years),
      experiences: byRecent(draft.experiences),
    };
    const result = hasChanges(editableFields(profile), fields)
      ? await saveMyProfile(session.token, fields)
      : ({ ok: true, data: profile } as const);
    setSaving(false);
    if (!result.ok) {
      setProblem("failed");
      return;
    }
    setProfile(result.data);
    stopEditing();
    setToast(true);
    headingRef.current?.focus();
  }

  return (
    <>
      <PageTitle title={draft ? t.editTitle : t.title} />
      {toast && (
        <SuccessToast
          title={t.savedTitle}
          body={t.savedBody}
          closeLabel={t.close}
          onClose={() => setToast(false)}
        />
      )}
      {draft ? (
        <EditProfile
          draft={draft}
          detailsProblems={tried ? checkDetails(draft.name, draft.years, draft.ageBands) : {}}
          onDraft={setDraft}
          open={open}
          onOpen={(form) => {
            setOpen(form);
            setProblem(null);
          }}
          saving={saving}
          problem={problem}
          onCancel={stopEditing}
          onSave={save}
        />
      ) : (
        <ViewProfile profile={profile} onEdit={startEditing} headingRef={headingRef} />
      )}
    </>
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* View                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

function ViewProfile({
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

/**
 * Subject tags: Quran on action/secondary, Arabic on the Arabic tint with amber words, as the design
 * has them (the dark values are the growth cards' Arabic pair).
 */
function SubjectTags({ subjects }: { subjects: readonly Subject[] }) {
  const { dict } = useI18n();
  const colour: Record<Subject, string> = {
    quran: "bg-secondary text-on-secondary",
    arabic:
      "bg-[#fff4de] text-[#e5a300] in-data-[theme=dark]:bg-[#604607] in-data-[theme=dark]:text-[#ffdd99]",
  };
  return (
    <ul className="flex flex-wrap gap-2">
      {subjects.map((subject) => (
        <li
          key={subject}
          className={`inline-flex rounded-full px-4 py-2 text-sm leading-5 font-bold ${colour[subject]}`}
        >
          {dict.teacher.profile.subjects[subject]}
        </li>
      ))}
    </ul>
  );
}

/** A list card: the H5 title (8px under it), then its items or its empty state. */
function ListCard({
  title,
  action,
  className = "",
  children,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`${CARD} ${className}`}>
      <div className="flex flex-wrap items-center gap-4 pb-2">
        <h2 id={id} className="min-w-0 flex-1 text-lg leading-6 font-bold text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The items of a list, with a subtle 1px line between them. */
function Items({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col divide-y divide-line">{children}</ul>;
}

/** An item row: the 40px icon bubble, 16px, the text, then its actions in Edit. */
function ItemRow({
  icon,
  children,
  actions,
}: {
  icon: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <li className="flex items-start gap-4 py-4">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,#5b2eff_12%,transparent)] text-primary"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {actions && <div className="flex shrink-0 gap-1 sm:gap-2">{actions}</div>}
    </li>
  );
}

const ITEM_TITLE = "leading-[22px] font-bold text-ink";
const ITEM_LINE = "text-sm leading-[22px] font-medium";

/** Experience: the job title, the organisation, the dates with how long it lasted, the place and
 * what was taught. */
function ExperienceItem({ item, actions }: { item: Experience; actions?: ReactNode }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.profile;
  const { years, months } = postLength(item, new Date());
  // "Sep 2018 – Dec 2023 · 5 yrs 4 mos", as the design counts it.
  const yearsText = years > 0 ? plural(locale, years, t.years) : "";
  const monthsText = months > 0 ? plural(locale, months, t.months) : "";
  const length =
    yearsText && monthsText
      ? fill(t.length, { years: yearsText, months: monthsText })
      : yearsText || monthsText;
  const dates = experienceDates(locale, item, t.present);
  return (
    <ItemRow icon={<BookOpenIcon />} actions={actions}>
      <p className={ITEM_TITLE}>
        <bdi>{item.title}</bdi>
      </p>
      <p className={`${ITEM_LINE} text-ink`}>
        <bdi>{item.organization}</bdi>
      </p>
      <p className={`${ITEM_LINE} text-ink-muted`}>
        {length ? `${dates} · ` : dates}
        {length && <span className="whitespace-nowrap">{length}</span>}
      </p>
      {item.location && (
        <p className={`${ITEM_LINE} text-ink-muted`}>
          <bdi>{item.location}</bdi>
        </p>
      )}
      {item.taught && (
        <p className={`${ITEM_LINE} text-ink`}>
          <bdi>{item.taught}</bdi>
        </p>
      )}
    </ItemRow>
  );
}

/** Qualification: its name, the institution and the year. */
function QualificationItem({ item, actions }: { item: Qualification; actions?: ReactNode }) {
  return (
    <ItemRow icon={<AwardIcon />} actions={actions}>
      <p className={ITEM_TITLE}>
        <bdi>{item.name}</bdi>
      </p>
      <p className={`${ITEM_LINE} text-ink`}>
        <bdi>{item.institution}</bdi>
      </p>
      <p className={`${ITEM_LINE} text-ink-muted`}>{item.year}</p>
    </ItemRow>
  );
}

/** Empty state: the icon in a 96px tint circle, the H3 title, one sentence and one action. */
function EmptyList({
  icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-6 text-center">
      <span
        aria-hidden="true"
        className="grid size-24 place-items-center rounded-full bg-secondary text-on-secondary [&_svg]:size-12"
      >
        {icon}
      </span>
      <h3 className="text-2xl leading-8 font-bold text-ink">{title}</h3>
      <p className="max-w-[478px] leading-6 font-medium text-ink-muted">{body}</p>
      <Button onClick={onAction}>
        <PlusIcon />
        {action}
      </Button>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* Edit                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

function EditProfile({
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
