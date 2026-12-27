import {
  type Problem,
  type DetailsProblems,
  toggleAges,
  toggleSubject,
} from "@/features/teacher/utils/profile-edit";
import { SelectField, TextField } from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Honorific, PROFILE_LIMITS } from "@/shared/api/teacher-profile";
import { AgeChips, SubjectChips, TextArea } from "@/features/teacher/components/profile-forms";
import { CARD, FIELD_IDS, type Draft } from "./profile-parts";

type DetailsFormProps = {
  id: string;
  draft: Draft;
  detailsProblems: Partial<Record<"name" | "ageBands" | "yearsOfExperience", Problem>>;
  onDraft: (draft: Draft) => void;
  nationalities: { value: string; label: string }[];
};

/** The teacher's own details. */
export function DetailsForm({
  id,
  draft,
  detailsProblems,
  onDraft,
  nationalities,
}: DetailsFormProps) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const problems = t.problems;
  const detailText = (problem: DetailsProblems[keyof DetailsProblems]) =>
    problem === "required" ? problems.required : problem ? problems[problem] : undefined;
  return (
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
          onChange={(text) => onDraft({ ...draft, teaches: { ...draft.teaches, [subject]: text } })}
        />
      ))}
    </section>
  );
}
