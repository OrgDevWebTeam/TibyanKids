import { Button, TextField } from "@tibyan/ui";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { CheckIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { fill } from "@/shared/utils/session-format";
import {
  type ExperienceDraft,
  type Problem,
  type QualificationDraft,
  SUBJECTS,
  type Subject,
  checkExperience,
  checkQualification,
  isClean,
  toExperience,
  toQualification,
} from "@/features/teacher/utils/profile-edit";
import { useI18n } from "@/shared/i18n/locale-data";
import { ageRange } from "@/shared/i18n/profile-format";
import {
  AGE_BANDS,
  type AgeBand,
  type Experience,
  PROFILE_LIMITS,
  type Qualification,
} from "@/shared/api/teacher-profile";

// The forms inside the teacher's profile (Figma "tibyan v2", 1 · Profile, Edit): the experience
// and qualification forms open in place, in their card, and the subject chips. A form's Save only
// changes the list on the page; Save changes at the top sends the profile.

/**
 * An item form: radius/xl, 24px around, 16px between, on bg/sunken at 80%, with its H6 title,
 * then Cancel (ghost) and Save (primary), 16px apart.
 */
function ItemForm({
  title,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);

  // The form opens on a click, so its first field takes the focus.
  useEffect(() => formRef.current?.querySelector("input")?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form
      ref={formRef}
      noValidate
      aria-labelledby={id}
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-button bg-[color-mix(in_srgb,var(--tibyan-surface-muted)_80%,transparent)] p-4 sm:p-6"
    >
      <h3 id={id} className="leading-[22px] font-bold text-ink">
        {title}
      </h3>
      {children}
      <div className="flex flex-wrap gap-4">
        <Button variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button type="submit">{t.save}</Button>
      </div>
    </form>
  );
}

/** The words for a field's problem. */
function useProblemText() {
  const { dict } = useI18n();
  const t = dict.teacher.profile.problems;
  return (problem: Problem | undefined, month = false) => {
    if (!problem) return undefined;
    if (problem === "required") return month ? t.chooseMonth : t.required;
    return t[problem];
  };
}

/** Moves the focus to the first field with a problem, in the form's order. */
function focusFirst<K extends string>(
  id: string,
  order: readonly K[],
  found: Partial<Record<K, unknown>>,
) {
  const first = order.find((key) => found[key]);
  if (first) document.getElementById(`${id}-${first}`)?.focus();
}

/**
 * Add or edit an experience (Figma "Edit · Add experience"): job title, school or organisation,
 * start and end months, still teaching, place, and what was taught with its 200 counter.
 */
export function ExperienceForm({
  title,
  draft,
  onChange,
  onCancel,
  onSave,
}: {
  title: string;
  draft: ExperienceDraft;
  onChange: (draft: ExperienceDraft) => void;
  onCancel: () => void;
  onSave: (item: Experience) => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const id = useId();
  const problemText = useProblemText();
  // Problems show once the teacher tries to save, then follow each change.
  const [tried, setTried] = useState(false);
  const problems = tried ? checkExperience(draft) : {};
  const set = (change: Partial<ExperienceDraft>) => onChange({ ...draft, ...change });

  function submit() {
    setTried(true);
    const found = checkExperience(draft);
    if (!isClean(found)) {
      focusFirst(id, ["title", "organization", "from", "to", "location", "taught"] as const, found);
      return;
    }
    onSave(toExperience(draft));
  }

  return (
    <ItemForm title={title} onSubmit={submit} onCancel={onCancel}>
      <TextField
        id={`${id}-title`}
        label={t.jobTitle}
        aria-required
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.title}
        error={problemText(problems.title)}
        onChange={(event) => set({ title: event.target.value })}
      />
      <TextField
        id={`${id}-organization`}
        label={t.organization}
        aria-required
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.organization}
        error={problemText(problems.organization)}
        onChange={(event) => set({ organization: event.target.value })}
      />
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-6">
        <TextField
          id={`${id}-from`}
          type="month"
          label={t.startDate}
          hint={t.monthHint}
          aria-required
          dir="ltr"
          placeholder="YYYY-MM"
          max={draft.current || !draft.to ? undefined : draft.to}
          value={draft.from}
          error={problemText(problems.from, true)}
          onChange={(event) => set({ from: event.target.value })}
        />
        <TextField
          id={`${id}-to`}
          // Still teaching: the end date waits, empty, with "Present" in it.
          type={draft.current ? "text" : "month"}
          label={t.endDate}
          hint={t.monthHint}
          aria-required={!draft.current}
          disabled={draft.current}
          dir={draft.current ? "auto" : "ltr"}
          placeholder={draft.current ? t.present : "YYYY-MM"}
          min={draft.from || undefined}
          value={draft.current ? "" : draft.to}
          error={problemText(problems.to, true)}
          onChange={(event) => set({ to: event.target.value })}
        />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start leading-6 font-bold text-ink">
        <span className="relative grid size-6 shrink-0">
          <input
            type="checkbox"
            checked={draft.current}
            onChange={(event) => set({ current: event.target.checked })}
            className={`peer size-6 cursor-pointer appearance-none rounded-lg border-2 border-control bg-surface checked:border-primary checked:bg-primary hover:border-control-hover ${FOCUS_RING}`}
          />
          <CheckIcon className="pointer-events-none absolute inset-0 m-auto size-4 text-on-primary opacity-0 peer-checked:opacity-100" />
        </span>
        {t.stillHere}
      </label>
      <TextField
        id={`${id}-location`}
        label={t.place}
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.location}
        error={problemText(problems.location)}
        onChange={(event) => set({ location: event.target.value })}
      />
      <TextArea
        id={`${id}-taught`}
        label={t.taught}
        max={PROFILE_LIMITS.taught}
        value={draft.taught}
        error={problemText(problems.taught)}
        onChange={(taught) => set({ taught })}
      />
    </ItemForm>
  );
}

/**
 * A text box with its count on the label's line ("48/200"), styled as the design system's text
 * field. The kit has no text area yet.
 */
export function TextArea({
  id,
  label,
  max,
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  max: number;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const { dict } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="leading-6 font-bold text-ink">
          {label}
        </label>
        <span id={`${id}-count`} className="text-caption font-medium text-ink-muted" dir="ltr">
          {fill(dict.teacher.profile.counter, { count: String(value.length), max: String(max) })}
        </span>
      </div>
      <textarea
        id={id}
        dir="auto"
        rows={3}
        maxLength={max}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-count ${id}-error` : `${id}-count`}
        onChange={(event) => onChange(event.target.value)}
        className={`resize-none rounded-control border-2 border-control bg-surface px-4 py-3 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover focus:border-primary aria-[invalid=true]:border-danger ${FOCUS_RING}`}
      />
      {error && (
        <p id={`${id}-error`} className="text-caption font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Add or edit a qualification (Figma "Edit · Edit qualification"): its name, the institution, the
 * year.
 */
export function QualificationForm({
  title,
  draft,
  onChange,
  onCancel,
  onSave,
}: {
  title: string;
  draft: QualificationDraft;
  onChange: (draft: QualificationDraft) => void;
  onCancel: () => void;
  onSave: (item: Qualification) => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const id = useId();
  const problemText = useProblemText();
  const [tried, setTried] = useState(false);
  const problems = tried ? checkQualification(draft, new Date()) : {};
  const set = (change: Partial<QualificationDraft>) => onChange({ ...draft, ...change });

  function submit() {
    setTried(true);
    const found = checkQualification(draft, new Date());
    if (!isClean(found)) {
      focusFirst(id, ["name", "institution", "year"] as const, found);
      return;
    }
    onSave(toQualification(draft));
  }

  return (
    <ItemForm title={title} onSubmit={submit} onCancel={onCancel}>
      <TextField
        id={`${id}-name`}
        label={t.qualificationName}
        aria-required
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.name}
        error={problemText(problems.name)}
        onChange={(event) => set({ name: event.target.value })}
      />
      <TextField
        id={`${id}-institution`}
        label={t.institution}
        aria-required
        maxLength={PROFILE_LIMITS.itemText}
        value={draft.institution}
        error={problemText(problems.institution)}
        onChange={(event) => set({ institution: event.target.value })}
      />
      <TextField
        id={`${id}-year`}
        label={t.year}
        aria-required
        inputMode="numeric"
        dir="ltr"
        maxLength={4}
        value={draft.year}
        error={problemText(problems.year)}
        onChange={(event) => set({ year: event.target.value })}
      />
    </ItemForm>
  );
}

type ChipsProps<T> = {
  label: string;
  chosen: readonly T[];
  help?: string;
  error?: string;
  onToggle: (item: T) => void;
};

/** Teaching subjects. */
export function SubjectChips(props: ChipsProps<Subject>) {
  const { subjects } = useI18n().dict.teacher.profile;
  return <Chips {...props} options={SUBJECTS} nameOf={(subject) => subjects[subject]} />;
}

/** The ages a teacher teaches. */
export function AgeChips(props: ChipsProps<AgeBand>) {
  return <Chips {...props} options={AGE_BANDS} nameOf={(band) => ageRange([band])} />;
}

/**
 * Choice chips (radius/full, 2px border, 16px across, 8px apart). A chosen chip shows a check, the
 * selected border and the secondary fill together, never colour alone.
 */
function Chips<T extends string>({
  label,
  options,
  nameOf,
  chosen,
  help,
  error,
  onToggle,
}: ChipsProps<T> & { options: readonly T[]; nameOf: (item: T) => string }) {
  const id = useId();
  const described = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <fieldset aria-describedby={described || undefined} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 leading-6 font-bold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((item) => {
          const on = chosen.includes(item);
          return (
            <button
              key={item}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(item)}
              className={`inline-flex min-h-control items-center gap-1.5 rounded-full border-2 px-4 py-2 leading-6 font-bold ${
                on
                  ? "border-primary bg-secondary text-on-secondary"
                  : "border-control bg-surface text-ink hover:border-control-hover"
              } ${FOCUS_RING}`}
            >
              {on && <CheckIcon className="size-5 shrink-0" />}
              {nameOf(item)}
            </button>
          );
        })}
      </div>
      {help && (
        <p id={`${id}-help`} className="text-sm leading-5 text-ink-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-caption font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
